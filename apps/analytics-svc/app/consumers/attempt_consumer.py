"""
Consumer lắng nghe queue "attempt.submitted" do practice-svc publish mỗi khi user nộp bài.
Chạy riêng process này (không chung process với uvicorn) — xem hướng dẫn chạy ở cuối file.

    python -m app.consumers.attempt_consumer
"""
import asyncio
import json
import logging

import aio_pika

from app.core.config import settings

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("attempt_consumer")

QUEUE_NAME = "attempt.submitted"


async def handle_message(message: aio_pika.IncomingMessage):
    async with message.process():
        payload = json.loads(message.body)
        # TODO: payload kỳ vọng có {attempt_id, user_id, question_ids, ...}
        # 1. Query attempt_answers tương ứng (qua API practice-svc, KHÔNG query thẳng DB service khác)
        # 2. Group theo grammar_topic_id / vocab_topic_id / format_id
        # 3. Upsert vào user_skill_stats / user_format_stats
        logger.info("Nhận sự kiện attempt.submitted: %s", payload)


async def main():
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with connection:
        channel = await connection.channel()
        await channel.set_qos(prefetch_count=10)
        queue = await channel.declare_queue(QUEUE_NAME, durable=True)
        await queue.consume(handle_message)
        logger.info("Đang lắng nghe queue '%s'...", QUEUE_NAME)
        await asyncio.Future()  # chạy mãi mãi


if __name__ == "__main__":
    asyncio.run(main())
