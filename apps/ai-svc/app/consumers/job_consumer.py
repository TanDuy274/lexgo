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

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.ai import AiGenerationJob
from app.schemas.generation import GenerateQuestionRequest, GenerateTestAudioRequest, GenerateVocabularyRequest, GenerateVocabularyAudioRequest
from app.services.question_generator import generate_questions
from app.services.vocabulary_generator import (
    generate_vocabulary_data, 
    extract_vocabulary_from_test, 
    generate_vocabulary_by_topics
)
from app.services.content_client import content_client
from app.services.tts_service import generate_audio_from_text, merge_audio_with_pydub
import httpx
import tempfile
import os

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("job_consumer")

QUEUE_NAME = "ai.generation_jobs"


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
    """Xử lý job sinh câu hỏi: gọi LLM → batch insert vào content-svc."""
    request = GenerateQuestionRequest.model_validate(job.input_payload)

    def check_cancel() -> bool:
        db.refresh(job)
        return job.status == "cancelled"

    # 1. Gọi LLM sinh câu hỏi
    questions_payload = await generate_questions(request, check_cancel=check_cancel)
    logger.info("Job %s: LLM sinh được %d câu hỏi", job.id, len(questions_payload))

    if check_cancel():
        raise asyncio.CancelledError("Job cancelled by user before insert")

    # 2. Batch insert vào content-svc
    # sourceRef: câu sinh ra truy ngược được về job (nguồn "ai" trong ngân hàng)
    created_ids = await content_client.batch_create_questions(
        {"questions": questions_payload, "sourceRef": str(job.id)}
    )
    logger.info("Job %s: Đã insert %d câu hỏi vào content-svc", job.id, len(created_ids))

    # 3. Lưu kết quả
    if not job.status == "cancelled":
        job.output_payload = {"created_question_ids": created_ids}
        job.status = "done"
        job.finished_at = datetime.now(timezone.utc)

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

        # 2. Sinh TTS audio
        try:
            audio_url = await generate_audio_from_text(request.word, voice="en-US-GuyNeural")
            vocab_data["audio_url"] = audio_url
        except Exception as e:
            logger.error("Job %s: Lỗi sinh TTS cho từ vựng: %s", job.id, e)
            vocab_data["audio_url"] = None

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
            audio_url = await generate_audio_from_text(item.word, voice="en-US-GuyNeural")
            if audio_url:
                await content_client.update_vocabulary_audio(item.id, audio_url)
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
                job.output_payload = {"error": str(exc)}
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

