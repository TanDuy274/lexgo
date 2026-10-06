"""
Consumer xử lý job bất đồng bộ (generate_question, generate_explanation, generate_roadmap,
grade_writing, grade_speaking) được đẩy vào queue "ai.generation_jobs" — chạy process riêng:

    python -m app.consumers.job_consumer
"""
import asyncio
import json
import logging
from datetime import datetime, timezone

import aio_pika
from pydantic import ValidationError

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.ai import AiGenerationJob
from app.schemas.generation import GenerateQuestionRequest, GenerateTestAudioRequest, GenerateVocabularyRequest, GenerateVocabularyAudioRequest
from app.services.question_generator import generate_questions, group_size_for
from app.services.vocabulary_generator import (
    generate_vocabulary_data, 
    extract_vocabulary_from_test, 
    generate_vocabulary_by_topics
)
from app.services.content_client import content_client
from app.core.llm_client import llm_client
from app.services.stock_photos import trigger_download
from app.services.tts_service import generate_audio_from_text, generate_word_audios, merge_audio_with_pydub
import httpx
import tempfile
import os

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("job_consumer")

QUEUE_NAME = "ai.generation_jobs"
# Mỗi lô sinh câu tạo thêm embedding cho tối đa chừng này câu cũ chưa có (kiểm trùng phủ dần cả ngân hàng)
EMBED_BACKFILL_PER_JOB = 20


def friendly_error(exc: Exception) -> str:
    """Lỗi kỹ thuật → câu người soạn hiểu được và biết làm gì tiếp."""
    if isinstance(exc, ValidationError):
        # Yêu cầu của lô sai dữ liệu (vd. dạng câu không hợp lệ cho Part): nêu trường sai, không đưa nguyên văn lỗi pydantic
        fields = ", ".join(sorted({".".join(str(x) for x in e["loc"]) or "?" for e in exc.errors()}))
        return f"Yêu cầu sinh câu không hợp lệ (trường: {fields}). Kiểm tra lại Part, dạng câu, độ khó của lô rồi đặt lại."
    msg = str(exc).lower()
    if any(k in msg for k in ("429", "quota", "rate limit", "resource_exhausted")):
        return "AI đang hết lượt hoặc quá tải. Thử lại sau ít phút (bấm Sinh bù)."
    if "định dạng" in msg or "json" in msg:
        return "AI trả kết quả sai định dạng nhiều lần. Thử lại, hoặc giảm số câu mỗi lô."
    if "httpstatuserror" in msg or "content-svc" in msg:
        return "Không lưu được câu vào ngân hàng (content-svc từ chối). Báo quản trị kỹ thuật xem log."
    if "connect" in msg or "timeout" in msg:
        return "Không kết nối được dịch vụ nội dung / AI. Thử lại sau."
    return f"Lô gặp lỗi: {str(exc)[:200]}"


async def download_file(url: str, dest_path: str):
    internal_url = url.replace(
        settings.minio_public_base_url,
        f"http://{settings.minio_endpoint}:{settings.minio_port}"
    )
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(internal_url)
        resp.raise_for_status()
        with open(dest_path, "wb") as f:
            f.write(resp.content)

async def handle_generate_test_audio(job: AiGenerationJob, db) -> None:
    """Xử lý job ghép audio cho test."""
    request = GenerateTestAudioRequest.model_validate(job.input_payload)

    def check_cancel() -> bool:
        db.refresh(job)
        return job.status == "cancelled"

    completed_passages = []

    for p in request.passages:
        if check_cancel():
            raise asyncio.CancelledError("Job cancelled by user")
        
        try:
            # 1. Sinh TTS cho intro_text
            # Dùng thư viện TTS đang có (generate_audio_from_text)
            intro_audio_url = await generate_audio_from_text(p.intro_text, voice="en-US-GuyNeural")
            
            # 2. Tải cả 2 file xuống thư mục tạm
            with tempfile.TemporaryDirectory() as tmpdir:
                intro_path = os.path.join(tmpdir, "intro.mp3")
                orig_path = os.path.join(tmpdir, "orig.mp3")
                
                await download_file(intro_audio_url, intro_path)
                await download_file(p.original_audio_url, orig_path)
                
                paths = [intro_path, orig_path]
                pauses = [1500]  # Pause before original audio (after intro)
                
                # 3. Generate TTS for each question and append
                import re
                for idx, q in enumerate(p.questions):
                    # Lược bỏ HTML khỏi câu hỏi
                    clean_text = re.sub(r'<[^>]+>', ' ', q.content).strip()
                    
                    q_text = f"Number {q.order_no}. {clean_text}"
                    q_url = await generate_audio_from_text(q_text, voice="en-US-GuyNeural")
                    q_path = os.path.join(tmpdir, f"q_{idx}.mp3")
                    await download_file(q_url, q_path)
                    
                    paths.append(q_path)
                    if idx == 0:
                        pauses.append(1500)  # Pause before the first question
                    else:
                        pauses.append(8000)  # Pause before subsequent questions
                
                # Thêm một khoảng lặng 8s ở cuối cùng để người dùng trả lời câu cuối
                # Ta có thể thêm một file empty audio hoặc tự chèn, 
                # nhưng thôi ta cứ để pydub xử lý pauses. 
                # Hàm pydub chỉ chèn TRƯỚC mỗi file. Nên ta sẽ cần tự thêm khoảng lặng ở cuối nếu muốn.
                # Cách đơn giản: thôi không cần thiết khoảng lặng sau câu cuối, UI có thể tự ngưng.
                
                # 4. Ghép audio bằng merge_audio_with_pydub
                merged_object_key = f"tests/{request.test_id}/passages/{p.passage_id}_merged.mp3"
                
                merged_url = await merge_audio_with_pydub(
                    paths=paths,
                    object_key=merged_object_key,
                    pauses_ms=pauses
                )
                
                completed_passages.append({
                    "passage_id": p.passage_id,
                    "audio_url": merged_url
                })
        except Exception as e:
            logger.error(f"Lỗi ghép audio passage {p.passage_id}: {e}")
            # Rơi lại dùng audio cũ
            completed_passages.append({
                "passage_id": p.passage_id,
                "audio_url": p.original_audio_url
            })

    if check_cancel():
        raise asyncio.CancelledError("Job cancelled by user before webhook")

    # Gọi webhook sang content-svc
    await content_client.update_test_audio(request.test_id, completed_passages)

    if not job.status == "cancelled":
        job.output_payload = {"passages_processed": len(completed_passages)}
        job.status = "done"
        job.finished_at = datetime.now(timezone.utc)

async def handle_generate_question(job: AiGenerationJob, db) -> None:
    """Một lô sinh câu (docs/api-contracts/ai-generation.md): sinh + tự kiểm → content-svc kiểm chuẩn đề và lưu."""
    request = GenerateQuestionRequest.model_validate(job.input_payload)

    def check_cancel() -> bool:
        db.refresh(job)
        return job.status == "cancelled"

    # Ảnh Unsplash được dùng cho lô này: báo Unsplash (điều khoản API), không chặn lô nếu lỗi
    if request.image_config.enabled and request.image_config.download_location:
        await asyncio.to_thread(trigger_download, request.image_config.download_location)

    # 0. Kiểm trùng cần embedding của câu đã có: mỗi lô tạo thêm một ít cho câu cũ còn thiếu (soạn tay, dữ liệu mẫu)
    await _backfill_embeddings(EMBED_BACKFILL_PER_JOB)

    # 1. Sinh, kiểm từng câu, kiểm trùng, giải thích RAG, audio
    gen = await generate_questions(request, check_cancel=check_cancel)
    logger.info("Job %s: %d câu đạt, %d bị loại trước khi lưu", job.id, len(gen.payloads), len(gen.rejected))
    if check_cancel():
        raise asyncio.CancelledError("Job cancelled by user before insert")

    # 2. content-svc chạy bộ kiểm tra chuẩn đề cho từng câu lẻ / cả nhóm rồi lưu (chờ duyệt, đúng kho)
    rejected = list(gen.rejected)
    created_ids: list[str] = []
    created_units: set[str] = set()  # câu lẻ hoặc nhóm câu đã lưu (để sinh bù đúng số đơn vị)
    duplicates: list[dict] = []
    if gen.payloads:
        body = {"questions": gen.payloads, "sourceRef": str(job.id), "pool": request.pool}
        if job.requested_by:
            body["createdBy"] = str(job.requested_by)
        res = await content_client.batch_create_questions(body)
        for c in res.get("created") or []:
            created_ids.append(c["id"])
            created_units.add(gen.payloads[c["index"]].get("passageGroupKey") or f"q{c['index']}")
            if c.get("index") in gen.flagged:
                duplicates.append({"question_id": c["id"], **gen.flagged[c["index"]]})
        seen_groups: set[str] = set()
        for f in res.get("failed") or []:
            item = gen.payloads[f["index"]] if f.get("index") is not None and f["index"] < len(gen.payloads) else {}
            group = item.get("passageGroupKey")
            if group and group in seen_groups:
                continue  # cả nhóm bị từ chối: chỉ ghi một lần
            if group:
                seen_groups.add(group)
            preview = (item.get("content") or (item.get("passage") or {}).get("content") or "")[:140]
            rejected.append({"stage": "save", "reasons": f.get("reasons") or [f.get("error")], "preview": preview})
    logger.info("Job %s: lưu %d câu, loại tổng %d", job.id, len(created_ids), len(rejected))

    # 3. Kết quả lô
    if not job.status == "cancelled":
        requested = request.count * group_size_for(request)
        job.output_payload = {
            "created_question_ids": created_ids,
            "rejected": rejected,
            "duplicates": duplicates,
            "requested": requested,
            "created": len(created_ids),
            "requested_units": request.count,
            "created_units": len(created_units),
            "llm_calls": gen.llm_calls,
            "models": sorted(m for m in gen.models if m),
        }
        job.status = "done" if created_ids or not rejected else "failed"
        if job.status == "failed":
            job.output_payload["error"] = "Mọi câu đều bị loại: " + "; ".join(rejected[0]["reasons"][:2])
        job.finished_at = datetime.now(timezone.utc)

async def _backfill_embeddings(limit: int) -> None:
    """Embedding cho câu cũ chưa có; lỗi (thường là hết lượt) thì bỏ qua, lô sau làm tiếp."""
    try:
        data = await content_client.questions_without_embedding(limit)
        items = []
        for q in data.get("items") or []:
            items.append({"id": q["id"], "embedding": await asyncio.to_thread(llm_client.embed, q["text"])})
        if items:
            await content_client.set_embeddings(items)
            logger.info("Backfill embedding: %d câu, còn %s", len(items), max(int(data.get("remaining") or 0) - len(items), 0))
    except Exception as exc:
        logger.warning("Backfill embedding dừng: %s", exc)


async def handle_generate_vocabulary(job: AiGenerationJob, db) -> None:
    """Xử lý job sinh từ vựng: gọi LLM → gọi TTS → trả về payload."""
    request = GenerateVocabularyRequest.model_validate(job.input_payload)

    def check_cancel() -> bool:
        db.refresh(job)
        return job.status == "cancelled"
        
    action_type = request.action_type

    if action_type == "magic_fill":
        # 1. Gọi LLM sinh thông tin từ vựng
        vocab_data = await generate_vocabulary_data(request)
        logger.info("Job %s: Đã sinh thông tin từ vựng cho từ '%s'", job.id, request.word)

        if check_cancel():
            raise asyncio.CancelledError("Job cancelled by user before TTS")

        # 2. Sinh TTS audio: mọi giọng của ngôn ngữ (tiếng Anh: Mỹ + Anh); giọng đầu là audio chính
        variants = await generate_word_audios(request.word, "en")
        vocab_data["audio_variants"] = variants
        vocab_data["audio_url"] = variants.get("us") or next(iter(variants.values()), None)

        # 3. Lưu kết quả
        if not job.status == "cancelled":
            job.output_payload = {"vocabulary_data": vocab_data}
            job.status = "done"
            job.finished_at = datetime.now(timezone.utc)
            
    elif action_type == "extract_from_test":
        # Gọi LLM tách từ từ đề thi
        vocab_list = await extract_vocabulary_from_test(request)
        logger.info("Job %s: Đã trích xuất %d từ vựng từ đề thi", job.id, len(vocab_list))
        
        if check_cancel():
            raise asyncio.CancelledError("Job cancelled by user before saving")

        if not job.status == "cancelled":
            job.output_payload = {"vocabulary_list_data": vocab_list}
            job.status = "done"
            job.finished_at = datetime.now(timezone.utc)
            
    elif action_type == "generate":
        # Gọi LLM sinh từ theo chủ đề
        vocab_list = await generate_vocabulary_by_topics(request)
        logger.info("Job %s: Đã sinh %d từ vựng theo chủ đề", job.id, len(vocab_list))
        
        if check_cancel():
            raise asyncio.CancelledError("Job cancelled by user before saving")

        if not job.status == "cancelled":
            job.output_payload = {"vocabulary_list_data": vocab_list}
            job.status = "done"
            job.finished_at = datetime.now(timezone.utc)
            
    else:
        logger.warning("Job %s: Unknown action_type '%s'", job.id, action_type)
        if not job.status == "cancelled":
            job.output_payload = {"error": f"Unknown action_type '{action_type}'"}
            job.status = "failed"
            job.finished_at = datetime.now(timezone.utc)


async def handle_generate_vocabulary_audio(job: AiGenerationJob, db) -> None:
    request = GenerateVocabularyAudioRequest.model_validate(job.input_payload)

    def check_cancel() -> bool:
        db.refresh(job)
        return job.status == "cancelled"

    success_count = 0
    failed_count = 0

    for item in request.items:
        if check_cancel():
            raise asyncio.CancelledError("Job cancelled by user")
        try:
            variants = await generate_word_audios(item.word, item.language)
            for accent, url in variants.items():
                await content_client.update_vocabulary_audio(item.id, url, accent)
            if variants:
                success_count += 1
            else:
                failed_count += 1
        except Exception as e:
            logger.error(f"Lỗi tạo audio cho từ vựng {item.id} ({item.word}): {e}")
            failed_count += 1

    if not job.status == "cancelled":
        job.output_payload = {"success_count": success_count, "failed_count": failed_count}
        job.status = "done"
        job.finished_at = datetime.now(timezone.utc)

async def handle_message(message: aio_pika.IncomingMessage):
    async with message.process():
        payload = json.loads(message.body)
        job_id = payload.get("job_id")
        job_type = payload.get("job_type")
        logger.info("Nhận job %s: %s", job_id, job_type)

        db = SessionLocal()
        try:
            job = db.query(AiGenerationJob).filter(AiGenerationJob.id == job_id).first()
            if not job:
                logger.warning("Không tìm thấy job %s trong DB", job_id)
                return
            # Lô bị huỷ khi còn chờ trong hàng đợi: bỏ qua, không ghi đè trạng thái "cancelled"
            if job.status == "cancelled":
                logger.info("Job %s đã bị huỷ, bỏ qua", job_id)
                return

            job.status = "processing"
            db.commit()

            # Dispatch theo job_type
            if job_type == "generate_question":
                await handle_generate_question(job, db)
            elif job_type == "generate_test_audio":
                await handle_generate_test_audio(job, db)
            elif job_type == "generate_vocabulary":
                await handle_generate_vocabulary(job, db)
            elif job_type == "generate_vocabulary_audio":
                await handle_generate_vocabulary_audio(job, db)
            else:
                logger.warning("job_type '%s' chưa được xử lý", job_type)
                job.status = "failed"
                job.output_payload = {"error": f"job_type '{job_type}' chưa implement"}
                job.finished_at = datetime.now(timezone.utc)

            db.commit()
            logger.info("Job %s hoàn thành với status='%s'", job_id, job.status)

        except asyncio.CancelledError:
            logger.info("Job %s bị hủy (Cancelled) bởi user.", job_id)
        except Exception as exc:
            logger.error("Job %s thất bại: %s", job_id, exc, exc_info=True)
            try:
                job.status = "failed"
                # Người soạn đọc `error`; bản kỹ thuật giữ ở `error_detail` để tra log
                job.output_payload = {"error": friendly_error(exc), "error_detail": str(exc)[:2000]}
                job.finished_at = datetime.now(timezone.utc)
                db.commit()
            except Exception:
                pass
        finally:
            db.close()


async def main():
    for _ in range(10):
        try:
            connection = await aio_pika.connect_robust(settings.rabbitmq_url)
            break
        except Exception as e:
            logger.warning("RabbitMQ connection failed, retrying in 5s... (%s)", e)
            await asyncio.sleep(5)
    else:
        raise Exception("Failed to connect to RabbitMQ after 10 retries")
        
    async with connection:
        channel = await connection.channel()
        await channel.set_qos(prefetch_count=1)   # xử lý tối đa 1 job tại một thời điểm để tránh lỗi rate limit
        queue = await channel.declare_queue(QUEUE_NAME, durable=True)
        await queue.consume(handle_message)
        logger.info("Đang lắng nghe queue '%s'...", QUEUE_NAME)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())

