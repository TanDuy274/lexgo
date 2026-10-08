"""
Sinh nội dung bằng AI qua hàng đợi (docs/api-contracts/ai-generation.md).

POST /generate/question            — đặt một lô sinh câu (trả job_id ngay)
GET  /generate/jobs                — danh sách lô gần đây (dùng chung Kho luyện tập / Kho đề thi)
GET  /generate/job/{id}            — trạng thái + kết quả một lô
POST /generate/job/{id}/refill     — sinh bù phần lô bị hụt
POST /generate/job/{id}/cancel     — hủy lô
POST /generate/embeddings/backfill — tạo embedding cho câu cũ (kiểm trùng)
"""
from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import aio_pika
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.llm_client import llm_client
from app.models.ai import AiGenerationJob
from app.schemas.generation import (
    GenerateBatchRequest,
    GenerateQuestionRequest,
    GenerateJobResponse,
    GenerateJobStatusResponse,
    GenerateTestAudioRequest,
    GenerateVocabularyRequest,
    GenerateVocabularyAudioRequest,
)
from app.services import stock_photos
from app.services.content_client import content_client

router = APIRouter()
logger = logging.getLogger(__name__)

QUEUE_NAME = "ai.generation_jobs"
STUCK_AFTER = timedelta(minutes=30)
GROUP_PARTS = ("P3", "P4", "P6", "P7")


def require_staff(user: dict = Depends(get_current_user)) -> dict:
    if not {"admin", "content_manager"} & set(user.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ quản trị viên / người soạn nội dung dùng được chức năng sinh bằng AI")
    return user


def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if "admin" not in (user.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ quản trị viên")
    return user


async def _enqueue(db: Session, job: AiGenerationJob) -> GenerateJobResponse:
    """Lưu job `queued` rồi đẩy id vào RabbitMQ cho ai-consumer; không đẩy được thì đánh dấu failed, trả 503."""
    db.add(job)
    db.commit()
    db.refresh(job)
    try:
        connection = await aio_pika.connect_robust(settings.rabbitmq_url)
        async with connection:
            channel = await connection.channel()
            await channel.declare_queue(QUEUE_NAME, durable=True)
            await channel.default_exchange.publish(
                aio_pika.Message(
                    body=json.dumps({"job_id": str(job.id), "job_type": job.job_type}).encode(),
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                ),
                routing_key=QUEUE_NAME,
            )
        logger.info("Published %s job %s to RabbitMQ", job.job_type, job.id)
    except Exception as exc:
        job.status = "failed"
        job.output_payload = {"error": str(exc)}
        db.commit()
        logger.error("Không publish được job %s: %s", job.id, exc)
        raise HTTPException(status_code=503, detail=f"Không kết nối được RabbitMQ: {exc}")
    return GenerateJobResponse(job_id=job.id)


def _question_job(payload: GenerateQuestionRequest, user_id: Optional[str]) -> AiGenerationJob:
    data = payload.model_dump(mode="json")
    if user_id:
        data["requested_by"] = user_id
    return AiGenerationJob(
        job_type="generate_question",
        input_payload=data,
        status="queued",
        requested_by=uuid.UUID(user_id) if user_id else None,
        pool=payload.pool,
        source_page=payload.source_page,
        test_id=payload.test_id,
    )


# ---------------------------------------------------------------------------
# Đặt lô
# ---------------------------------------------------------------------------

@router.post("/question", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_question(
    payload: GenerateQuestionRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(require_staff),
):
    """Một lô sinh câu. Kho đích do nơi bấm quyết định (Kho luyện tập → practice, Kho đề thi → exam)."""
    return await _enqueue(db, _question_job(payload, user.get("sub")))


@router.post("/batch", status_code=202)
async def trigger_generate_batch(
    payload: GenerateBatchRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(require_staff),
):
    """Đợt nhiều lô cho một đề đang ráp (tạo đề bằng AI, docs/phan_tich_sinh_bang_ai.md §7): các lô chung `batch_id`,
    gắn `test_id`, nơi bấm = trình dựng đề. Lô nào không đẩy được vào hàng đợi thì dừng, các lô đã đặt vẫn chạy."""
    batch_id = uuid.uuid4()
    job_ids: list[str] = []
    for lot in payload.lots:
        lot = lot.model_copy(update={"test_id": payload.test_id, "source_page": "test_builder"})
        job = _question_job(lot, user.get("sub"))
        job.batch_id = batch_id
        job_ids.append(str((await _enqueue(db, job)).job_id))
    return {"batch_id": str(batch_id), "job_ids": job_ids}


@router.post("/test-audio", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_test_audio(
    payload: GenerateTestAudioRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """Ghép audio cả đề (tốn TTS): chỉ admin / người soạn."""
    return await _enqueue(db, AiGenerationJob(
        job_type="generate_test_audio", input_payload=payload.model_dump(mode="json"), status="queued"))


@router.post("/vocabulary", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_vocabulary(
    payload: GenerateVocabularyRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(require_staff),
):
    return await _enqueue(db, AiGenerationJob(
        job_type="generate_vocabulary", input_payload=payload.model_dump(mode="json"), status="queued",
        requested_by=uuid.UUID(user["sub"]) if user.get("sub") else None))


@router.post("/vocabulary-audio", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_vocabulary_audio(
    payload: GenerateVocabularyAudioRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(require_staff),
):
    return await _enqueue(db, AiGenerationJob(
        job_type="generate_vocabulary_audio", input_payload=payload.model_dump(mode="json"), status="queued",
        requested_by=uuid.UUID(user["sub"]) if user.get("sub") else None))


# ---------------------------------------------------------------------------
# Xem lô
# ---------------------------------------------------------------------------

def _request_summary(job: AiGenerationJob) -> Optional[dict]:
    if job.job_type != "generate_question":
        return None
    p = job.input_payload or {}
    keys = ("part_code", "part_id", "count", "difficulty", "grammar_topic_ids", "vocab_topic_ids", "question_format",
            "questions_per_passage", "passage_format", "passage_type_id", "with_graphic", "speaker_count")
    return {k: p.get(k) for k in keys}


def _result_summary(job: AiGenerationJob) -> Optional[dict]:
    out = job.output_payload or {}
    if job.job_type != "generate_question" or "requested" not in out:
        return None
    return {k: out.get(k) for k in ("requested", "created", "requested_units", "created_units", "llm_calls", "models",
                                    "refilled_by")} | {"rejected": len(out.get("rejected") or [])}


def _iso(t: Optional[datetime]) -> Optional[str]:
    return t.isoformat() if t else None


@router.get("/jobs")
def list_jobs(
    pool: Optional[str] = Query(None, pattern="^(exam|practice)$"),
    status: Optional[str] = Query(None, pattern="^(queued|processing|done|failed|cancelled)$"),
    test_id: Optional[uuid.UUID] = Query(None, description="Lô sinh cho một đề đang ráp"),
    batch_id: Optional[uuid.UUID] = Query(None, description="Các lô của một đợt"),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """Lô sinh câu gần đây, mới nhất trước."""
    q = db.query(AiGenerationJob).filter(AiGenerationJob.job_type == "generate_question")
    if pool:
        q = q.filter(AiGenerationJob.pool == pool)
    if status:
        q = q.filter(AiGenerationJob.status == status)
    if test_id:
        q = q.filter(AiGenerationJob.test_id == test_id)
    if batch_id:
        q = q.filter(AiGenerationJob.batch_id == batch_id)
    return [{
        "job_id": str(j.id), "job_type": j.job_type, "status": j.status,
        "created_at": _iso(j.created_at), "finished_at": _iso(j.finished_at),
        "requested_by": str(j.requested_by) if j.requested_by else None,
        "pool": j.pool, "source_page": j.source_page, "test_id": str(j.test_id) if j.test_id else None,
        "batch_id": str(j.batch_id) if j.batch_id else None,
        "request": _request_summary(j), "result": _result_summary(j),
        "error": (j.output_payload or {}).get("error"),
        "refilled_by": (j.output_payload or {}).get("refilled_by"),
    } for j in q.order_by(AiGenerationJob.created_at.desc()).limit(limit).all()]


@router.get("/status")
async def ai_status(_: dict = Depends(require_staff)):
    """Trạng thái AI cho admin: ai-svc trả lời được nghĩa là API chạy; `worker` = có ai-consumer đang nghe
    hàng đợi (không có thì lô / AI điền / tạo audio nằm "chờ" mãi). Không gọi LLM."""
    try:
        connection = await asyncio.wait_for(aio_pika.connect_robust(settings.rabbitmq_url), timeout=3)
        async with connection:
            channel = await connection.channel()
            queue = await channel.declare_queue(QUEUE_NAME, durable=True, passive=True)
            res = queue.declaration_result
            return {"api": True, "queue": True, "worker": res.consumer_count > 0,
                    "consumers": res.consumer_count, "waiting": res.message_count}
    except Exception as exc:  # RabbitMQ tắt / chưa có hàng đợi: coi như không có bộ xử lý
        logger.warning("Không đọc được trạng thái hàng đợi AI: %s", exc)
        return {"api": True, "queue": False, "worker": False, "consumers": 0, "waiting": None}


@router.get("/jobs/summary")
def jobs_summary(days: int = Query(7, ge=1, le=90), db: Session = Depends(get_db),
                 _: dict = Depends(require_staff)):
    """Job lỗi trong 7 ngày và job treo (queued / processing quá 30 phút), cho mục "Cần xử lý" ở Tổng quan admin.
    `period`: số job tạo trong `days` ngày gần nhất theo trạng thái và theo loại (khối AI ở Tổng quan)."""
    now = datetime.now(timezone.utc).replace(tzinfo=None)  # cột TIMESTAMP không có múi giờ
    since = now - timedelta(days=days)
    by_status = dict(
        db.query(AiGenerationJob.status, func.count())
        .filter(AiGenerationJob.created_at >= since)
        .group_by(AiGenerationJob.status)
        .all()
    )
    by_type = [
        {"job_type": t or "unknown", "total": n, "failed": f}
        for t, n, f in db.query(AiGenerationJob.job_type, func.count(),
                                func.count().filter(AiGenerationJob.status == "failed"))
        .filter(AiGenerationJob.created_at >= since)
        .group_by(AiGenerationJob.job_type)
        .order_by(func.count().desc())
        .all()
    ]
    failed = (
        db.query(AiGenerationJob)
        .filter(AiGenerationJob.status == "failed", AiGenerationJob.created_at >= now - timedelta(days=7))
        .order_by(AiGenerationJob.created_at.desc())
        .all()
    )
    stuck = (
        db.query(AiGenerationJob)
        .filter(AiGenerationJob.status.in_(["queued", "processing"]),
                AiGenerationJob.created_at < now - STUCK_AFTER)
        .count()
    )
    return {
        "failed_7d": len(failed),
        "stuck": stuck,
        "last_error": ((failed[0].output_payload or {}).get("error") if failed else None),
        "last_failed_at": failed[0].created_at.isoformat() if failed else None,
        "period": {
            "days": days,
            "total": sum(by_status.values()),
            "done": by_status.get("done", 0),
            "failed": by_status.get("failed", 0),
            "running": by_status.get("queued", 0) + by_status.get("processing", 0),
            "cancelled": sum(n for st, n in by_status.items() if st not in ("done", "failed", "queued", "processing")),
            "by_type": by_type,
        },
    }


def _get_job(db: Session, job_id: uuid.UUID) -> AiGenerationJob:
    job = db.query(AiGenerationJob).filter(AiGenerationJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy job {job_id}")
    return job


@router.get("/job/{job_id}", response_model=GenerateJobStatusResponse)
def get_job_status(job_id: uuid.UUID, db: Session = Depends(get_db), _: dict = Depends(require_staff)):
    job = _get_job(db, job_id)
    out = job.output_payload or {}
    return GenerateJobStatusResponse(
        job_id=job.id,
        job_type=job.job_type,
        status=job.status,
        created_at=_iso(job.created_at),
        finished_at=_iso(job.finished_at),
        created_question_ids=out.get("created_question_ids", []),
        error_message=out.get("error"),
        vocabulary_data=out.get("vocabulary_data"),
        vocabulary_list_data=out.get("vocabulary_list_data"),
        pool=job.pool,
        source_page=job.source_page,
        test_id=str(job.test_id) if job.test_id else None,
        requested_by=str(job.requested_by) if job.requested_by else None,
        request=_request_summary(job),
        result=_result_summary(job),
        rejected=out.get("rejected") or [],
        duplicates=out.get("duplicates") or [],
    )


@router.post("/job/{job_id}/refill", response_model=GenerateJobResponse, status_code=202)
async def refill_job(job_id: uuid.UUID, db: Session = Depends(get_db), user: dict = Depends(require_staff)):
    """Sinh bù: lô mới cùng yêu cầu, số lượng = số câu lẻ / nhóm còn hụt của lô gốc."""
    job = _get_job(db, job_id)
    out = job.output_payload or {}
    if job.job_type != "generate_question" or job.status not in ("done", "failed", "cancelled"):
        raise HTTPException(status_code=400, detail="Chỉ sinh bù được lô sinh câu đã kết thúc.")
    if out.get("refilled_by"):
        raise HTTPException(status_code=409, detail="Lô này đã được sinh bù rồi; xem lô sinh bù trong danh sách.")
    missing = (out.get("requested_units") or (job.input_payload or {}).get("count", 0)) - (out.get("created_units") or 0)
    if missing <= 0:
        raise HTTPException(status_code=400, detail="Lô này không bị hụt.")
    payload = GenerateQuestionRequest.model_validate({**(job.input_payload or {}), "count": missing})
    res = await _enqueue(db, _question_job(payload, user.get("sub")))
    # Ghi lại để không sinh bù cùng một lô hai lần
    job.output_payload = {**out, "refilled_by": str(res.job_id)}
    db.commit()
    return res


@router.post("/job/{job_id}/cancel", status_code=200)
def cancel_job(job_id: uuid.UUID, db: Session = Depends(get_db), _: dict = Depends(require_staff)):
    """Hủy lô: worker thấy trạng thái cancelled thì dừng; câu đã lưu vẫn giữ và vẫn chờ duyệt."""
    job = _get_job(db, job_id)
    if job.status in ["done", "failed", "cancelled"]:
        return {"status": "ok", "message": f"Job đã ở trạng thái {job.status}, không cần hủy."}
    job.status = "cancelled"
    job.finished_at = datetime.now(timezone.utc)
    job.output_payload = {**(job.output_payload or {}), "error": "Người dùng đã hủy lô."}
    db.commit()
    logger.info("Job %s đã bị hủy bởi user", job_id)
    return {"status": "ok", "message": "Đã yêu cầu hủy job thành công."}


# ---------------------------------------------------------------------------
# Kho ảnh Part 1 (Unsplash)
# ---------------------------------------------------------------------------

@router.get("/photos")
def search_stock_photos(
    query: str = Query(..., min_length=2, max_length=80),
    page: int = Query(1, ge=1, le=20),
    _: dict = Depends(require_staff),
):
    """Tìm ảnh Unsplash cho Part 1 (key giữ ở server). Kết quả có URL hotlink + ghi công + download_location."""
    try:
        return stock_photos.search_photos(query, page)
    except stock_photos.StockPhotoError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


class PhotoDownloadRequest(BaseModel):
    download_location: str = Field(..., max_length=500)


@router.post("/photos/download", status_code=204)
def report_photo_download(payload: PhotoDownloadRequest, _: dict = Depends(require_staff)):
    """Báo Unsplash ảnh đã được dùng khi người soạn chọn ảnh cho câu soạn tay (điều khoản Unsplash API).
    Lô AI tự báo trong ai-consumer. Chỉ gọi tới api.unsplash.com."""
    stock_photos.trigger_download(payload.download_location)


# ---------------------------------------------------------------------------
# Kiểm trùng: tạo embedding cho câu cũ
# ---------------------------------------------------------------------------

@router.post("/embeddings/backfill")
async def backfill_embeddings(limit: int = Query(50, ge=1, le=200), _: dict = Depends(require_admin)):
    """Tạo embedding cho tối đa `limit` câu chưa có, để kiểm trùng câu AI sinh với ngân hàng. Gọi lại tới khi remaining = 0."""
    data = await content_client.questions_without_embedding(limit)
    items = []
    for q in data.get("items") or []:
        try:
            items.append({"id": q["id"], "embedding": await asyncio.to_thread(llm_client.embed, q["text"])})
        except Exception as exc:
            logger.warning("Không tạo được embedding cho câu %s: %s", q["id"], exc)
            break  # thường là hết lượt: dừng, lần gọi sau làm tiếp
    for k in range(0, len(items), 50):
        await content_client.set_embeddings(items[k:k + 50])
    return {"embedded": len(items), "remaining": max(int(data.get("remaining") or 0) - len(items), 0)}
