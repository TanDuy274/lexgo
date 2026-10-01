"""
Router: POST /generate/question  — Trigger sinh câu hỏi async (trả job_id ngay)
        GET  /generate/job/{id}  — Polling status của job
"""
from __future__ import annotations

import json
import uuid
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

import aio_pika
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.models.ai import AiGenerationJob
from app.schemas.generation import (
    GenerateQuestionRequest,
    GenerateJobResponse,
    GenerateJobStatusResponse,
    GenerateTestAudioRequest,
    GenerateVocabularyRequest,
    GenerateVocabularyAudioRequest,
)

router = APIRouter()
logger = logging.getLogger(__name__)

QUEUE_NAME = "ai.generation_jobs"


def require_staff(user: dict = Depends(get_current_user)) -> dict:
    # Mọi route /generate/* đều tốn hạn mức LLM/TTS và ghi vào kho nội dung → chỉ admin / content manager
    if not {"admin", "content_manager"} & set(user.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ quản trị viên / người soạn nội dung dùng được sinh nội dung AI")
    return user


# ---------------------------------------------------------------------------
# POST /generate/question
# ---------------------------------------------------------------------------

@router.post("/question", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_question(
    payload: GenerateQuestionRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """
    Nhận yêu cầu sinh câu hỏi từ admin, tạo job record ngay với status='queued',
    publish job_id vào RabbitMQ để job_consumer xử lý bất đồng bộ,
    trả về job_id để client polling.
    """
    # 1. Tạo job record trong DB
    job = AiGenerationJob(
        job_type="generate_question",
        input_payload=payload.model_dump(mode="json"),
        status="queued",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    # 2. Publish vào RabbitMQ
    try:
        connection = await aio_pika.connect_robust(settings.rabbitmq_url)
        async with connection:
            channel = await connection.channel()
            await channel.declare_queue(QUEUE_NAME, durable=True)
            message_body = json.dumps({
                "job_id": str(job.id),
                "job_type": "generate_question",
            }).encode()
            await channel.default_exchange.publish(
                aio_pika.Message(
                    body=message_body,
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                ),
                routing_key=QUEUE_NAME,
            )
        logger.info("Published generate_question job %s to RabbitMQ", job.id)
    except Exception as exc:
        # Nếu không publish được → mark failed, trả lỗi
        job.status = "failed"
        job.output_payload = {"error": str(exc)}
        db.commit()
        logger.error("Không publish được job %s: %s", job.id, exc)
        raise HTTPException(
            status_code=503,
            detail=f"Không kết nối được RabbitMQ: {exc}",
        )

    return GenerateJobResponse(job_id=job.id)


# ---------------------------------------------------------------------------
# POST /generate/test-audio
# ---------------------------------------------------------------------------

@router.post("/test-audio", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_test_audio(
    payload: GenerateTestAudioRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """
    Nhận yêu cầu ghép audio cho bài test từ content-svc, tạo job record với status='queued',
    publish vào RabbitMQ để xử lý bất đồng bộ.
    """
    job = AiGenerationJob(
        job_type="generate_test_audio",
        input_payload=payload.model_dump(mode="json"),
        status="queued",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    try:
        connection = await aio_pika.connect_robust(settings.rabbitmq_url)
        async with connection:
            channel = await connection.channel()
            await channel.declare_queue(QUEUE_NAME, durable=True)
            message_body = json.dumps({
                "job_id": str(job.id),
                "job_type": "generate_test_audio",
            }).encode()
            await channel.default_exchange.publish(
                aio_pika.Message(
                    body=message_body,
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                ),
                routing_key=QUEUE_NAME,
            )
        logger.info("Published generate_test_audio job %s to RabbitMQ", job.id)
    except Exception as exc:
        job.status = "failed"
        job.output_payload = {"error": str(exc)}
        db.commit()
        logger.error("Không publish được job %s: %s", job.id, exc)
        raise HTTPException(
            status_code=503,
            detail=f"Không kết nối được RabbitMQ: {exc}",
        )

    return GenerateJobResponse(job_id=job.id)

# ---------------------------------------------------------------------------
# POST /generate/vocabulary
# ---------------------------------------------------------------------------

@router.post("/vocabulary", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_vocabulary(
    payload: GenerateVocabularyRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """
    Nhận yêu cầu sinh từ vựng bằng AI, tạo job record với status='queued',
    publish vào RabbitMQ để xử lý bất đồng bộ.
    """
    job = AiGenerationJob(
        job_type="generate_vocabulary",
        input_payload=payload.model_dump(mode="json"),
        status="queued",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    try:
        connection = await aio_pika.connect_robust(settings.rabbitmq_url)
        async with connection:
            channel = await connection.channel()
            await channel.declare_queue(QUEUE_NAME, durable=True)
            message_body = json.dumps({
                "job_id": str(job.id),
                "job_type": "generate_vocabulary",
            }).encode()
            await channel.default_exchange.publish(
                aio_pika.Message(
                    body=message_body,
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                ),
                routing_key=QUEUE_NAME,
            )
        logger.info("Published generate_vocabulary job %s to RabbitMQ", job.id)
    except Exception as exc:
        job.status = "failed"
        job.output_payload = {"error": str(exc)}
        db.commit()
        logger.error("Không publish được job %s: %s", job.id, exc)
        raise HTTPException(
            status_code=503,
            detail=f"Không kết nối được RabbitMQ: {exc}",
        )

    return GenerateJobResponse(job_id=job.id)

# ---------------------------------------------------------------------------
# POST /generate/vocabulary-audio
# ---------------------------------------------------------------------------

@router.post("/vocabulary-audio", response_model=GenerateJobResponse, status_code=202)
async def trigger_generate_vocabulary_audio(
    payload: GenerateVocabularyAudioRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    job = AiGenerationJob(
        job_type="generate_vocabulary_audio",
        input_payload=payload.model_dump(mode="json"),
        status="queued",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    try:
        connection = await aio_pika.connect_robust(settings.rabbitmq_url)
        async with connection:
            channel = await connection.channel()
            await channel.declare_queue(QUEUE_NAME, durable=True)
            message_body = json.dumps({
                "job_id": str(job.id),
                "job_type": "generate_vocabulary_audio",
            }).encode()
            await channel.default_exchange.publish(
                aio_pika.Message(
                    body=message_body,
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                ),
                routing_key=QUEUE_NAME,
            )
        logger.info("Published generate_vocabulary_audio job %s to RabbitMQ", job.id)
    except Exception as exc:
        job.status = "failed"
        job.output_payload = {"error": str(exc)}
        db.commit()
        logger.error("Không publish được job %s: %s", job.id, exc)
        raise HTTPException(
            status_code=503,
            detail=f"Không kết nối được RabbitMQ: {exc}",
        )

    return GenerateJobResponse(job_id=job.id)


# ---------------------------------------------------------------------------
# GET /generate/jobs/summary — cho mục "Cần xử lý" ở Tổng quan admin
# ---------------------------------------------------------------------------

STUCK_AFTER = timedelta(minutes=30)


@router.get("/jobs/summary")
def jobs_summary(db: Session = Depends(get_db), _: dict = Depends(require_staff)):
    """Job lỗi trong 7 ngày và job treo (queued / processing quá 30 phút)."""
    now = datetime.now(timezone.utc).replace(tzinfo=None)  # cột TIMESTAMP không có múi giờ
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
    }


# ---------------------------------------------------------------------------
# GET /generate/job/{job_id}
# ---------------------------------------------------------------------------

@router.get("/job/{job_id}", response_model=GenerateJobStatusResponse)
def get_job_status(
    job_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """Polling endpoint — client hỏi status của job theo job_id."""
    job = db.query(AiGenerationJob).filter(AiGenerationJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy job {job_id}")

    # Lấy danh sách question IDs nếu job đã done
    created_ids: list[str] = []
    error_msg: Optional[str] = None
    vocabulary_data: Optional[dict] = None
    vocabulary_list_data: Optional[list[dict]] = None
    
    if job.output_payload:
        created_ids = job.output_payload.get("created_question_ids", [])
        error_msg = job.output_payload.get("error")
        vocabulary_data = job.output_payload.get("vocabulary_data")
        vocabulary_list_data = job.output_payload.get("vocabulary_list_data")

    return GenerateJobStatusResponse(
        job_id=job.id,
        job_type=job.job_type,
        status=job.status,
        created_at=job.created_at.isoformat() if job.created_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
        created_question_ids=created_ids,
        error_message=error_msg,
        vocabulary_data=vocabulary_data,
        vocabulary_list_data=vocabulary_list_data,
    )


# ---------------------------------------------------------------------------
# POST /generate/job/{job_id}/cancel
# ---------------------------------------------------------------------------

@router.post("/job/{job_id}/cancel", status_code=200)
def cancel_job(
    job_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: dict = Depends(require_staff),
):
    """
    Client yêu cầu hủy job.
    Cập nhật status = 'cancelled' trong DB.
    Worker nếu thấy status này sẽ dừng xử lý.
    """
    job = db.query(AiGenerationJob).filter(AiGenerationJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy job {job_id}")

    if job.status in ["done", "failed", "cancelled"]:
        return {"status": "ok", "message": f"Job đã ở trạng thái {job.status}, không cần hủy."}

    job.status = "cancelled"
    job.finished_at = datetime.now(timezone.utc)
    if not job.output_payload:
        job.output_payload = {}
    job.output_payload["error"] = "User cancelled the job."
    db.commit()
    logger.info("Job %s đã bị hủy bởi user", job_id)

    return {"status": "ok", "message": "Đã yêu cầu hủy job thành công."}
