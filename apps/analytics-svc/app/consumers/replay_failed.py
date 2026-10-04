"""
Xem / chạy lại các message attempt.submitted xử lý lỗi (consumer giữ chúng ở queue attempt.submitted.failed).

    python -m app.consumers.replay_failed           # liệt kê lỗi, không chuyển
    python -m app.consumers.replay_failed --apply   # chuyển lại vào attempt.submitted để xử lý lại

Trong Docker: docker compose exec analytics-svc python -m app.consumers.replay_failed --apply
Chạy lại an toàn: attempt đã xử lý xong được bỏ qua (processed_attempts), attempt lỗi thì đã rollback.
Chỉ chuyển số message có trong queue lúc bắt đầu: message lỗi lần nữa quay lại queue lỗi, không lặp vô hạn.
"""
import asyncio
import json
import sys

import aio_pika
from aio_pika.abc import AbstractIncomingMessage

from app.consumers.attempt_consumer import FAILED_QUEUE, QUEUE_NAME
from app.core.config import settings


def _describe(msg: AbstractIncomingMessage) -> str:
    try:
        payload = json.loads(msg.body)
        data = payload.get("data", payload) if isinstance(payload, dict) else {}
        who = f"attempt {data.get('attemptId')} user {data.get('userId')}"
    except ValueError:
        who = f"payload không phải JSON ({len(msg.body)} byte)"
    headers = msg.headers or {}
    return f"{headers.get('x-failed-at', '?')}  {who}\n    lỗi: {headers.get('x-error', '?')}"


async def main(apply: bool) -> None:
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with connection:
        channel = await connection.channel()
        failed = await channel.declare_queue(FAILED_QUEUE, durable=True)
        total = failed.declaration_result.message_count
        print(f"{total} message trong {FAILED_QUEUE}")
        held: list[AbstractIncomingMessage] = []
        for _ in range(total):
            msg = await failed.get(no_ack=False, fail=False)
            if msg is None:
                break
            print("-", _describe(msg))
            if apply:
                await channel.default_exchange.publish(
                    aio_pika.Message(body=msg.body, content_type=msg.content_type,
                                     delivery_mode=aio_pika.DeliveryMode.PERSISTENT),
                    routing_key=QUEUE_NAME,
                )
                await msg.ack()
            else:
                held.append(msg)  # chỉ xem: giữ chưa ack để lần get sau lấy message kế tiếp
        for msg in held:
            await msg.nack(requeue=True)  # trả lại queue lỗi
        if total:
            print(f"Đã chuyển {total} message về {QUEUE_NAME}." if apply else "Thêm --apply để chạy lại.")


if __name__ == "__main__":
    asyncio.run(main("--apply" in sys.argv))
