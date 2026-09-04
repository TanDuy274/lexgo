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
from app.schemas.generation import GenerateQuestionRequest
from app.services.question_generator import generate_questions
from app.services.content_client import content_client

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("job_consumer")

QUEUE_NAME = "ai.generation_jobs"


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
    created_ids = await content_client.batch_create_questions(questions_payload)
    logger.info("Job %s: Đã insert %d câu hỏi vào content-svc", job.id, len(created_ids))

    # 3. Lưu kết quả
    if not job.status == "cancelled":
        job.output_payload = {"created_question_ids": created_ids}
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
        await channel.set_qos(prefetch_count=3)   # xử lý tối đa 3 job song song
        queue = await channel.declare_queue(QUEUE_NAME, durable=True)
        await queue.consume(handle_message)
        logger.info("Đang lắng nghe queue '%s'...", QUEUE_NAME)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())

