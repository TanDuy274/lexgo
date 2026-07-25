"""
Consumer xử lý job bất đồng bộ (generate_question, generate_explanation, generate_roadmap,
grade_writing, grade_speaking) được đẩy vào queue "ai.generation_jobs" — chạy process riêng:

    python -m app.consumers.job_consumer
"""
import asyncio
import json
import logging

import aio_pika

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.ai import AiGenerationJob

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("job_consumer")

QUEUE_NAME = "ai.generation_jobs"


async def handle_message(message: aio_pika.IncomingMessage):
    async with message.process():
        payload = json.loads(message.body)
        job_id = payload.get("job_id")
        job_type = payload.get("job_type")
        logger.info("Xử lý job %s: %s", job_id, job_type)

        db = SessionLocal()
        try:
            job = db.query(AiGenerationJob).filter(AiGenerationJob.id == job_id).first()
            if not job:
                logger.warning("Không tìm thấy job %s", job_id)
                return

            job.status = "processing"
            db.commit()

            # TODO: dispatch theo job_type -> gọi llm_client tương ứng
            # if job_type == "generate_question": ...
            # elif job_type == "generate_explanation": ...

            job.status = "done"
            db.commit()
        finally:
            db.close()


async def main():
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with connection:
        channel = await connection.channel()
        await channel.set_qos(prefetch_count=5)
        queue = await channel.declare_queue(QUEUE_NAME, durable=True)
        await queue.consume(handle_message)
        logger.info("Đang lắng nghe queue '%s'...", QUEUE_NAME)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
