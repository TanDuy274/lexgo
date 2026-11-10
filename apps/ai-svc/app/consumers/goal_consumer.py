"""
Nghe `exam_goal.created` (user-svc, queue `ai_tasks_queue`) → lập lộ trình thích ứng.

Nội dung lộ trình do thuật toán chọn từ mức thành thạo (app/services/path_planner.py); LLM chỉ đặt tên chặng.
Event chỉ được phát khi mục tiêu tạo mới hoặc đổi điểm / ngày / kỳ thi (hợp đồng adaptive-path.md §E).
"""
import asyncio
import json
import logging
import os

import aio_pika

from app.services.path_planner import build_and_save_plan

logger = logging.getLogger(__name__)


def goal_from_event(data: dict) -> dict | None:
    """`targetScore` trong event là chuỗi (cột varchar của user-svc) → tự int()."""
    try:
        target = int(str(data.get("targetScore", "")).strip())
    except ValueError:
        return None
    minutes = data.get("dailyMinutes")
    return {
        "target_score": target,
        "target_date": data.get("targetDate") or None,
        "daily_minutes": int(minutes) if minutes not in (None, "") else None,
    }


async def process_message(message: aio_pika.IncomingMessage):
    async with message.process():
        body = json.loads(message.body.decode())
        # NestJS ClientProxy.emit bọc payload trong {pattern, data}. Queue dùng chung tên ai_tasks_queue,
        # nên bỏ qua event khác (nếu sau này có) thay vì hiểu nhầm thành mục tiêu học.
        pattern = body.get("pattern")
        if pattern and pattern != "exam_goal.created":
            logger.warning("Bỏ qua event %s trên ai_tasks_queue (chỉ xử lý exam_goal.created)", pattern)
            return
        data = body.get("data", body)
        logger.info("Nhận exam_goal.created: %s", data)
        user_id, goal_id = data.get("userId"), data.get("goalId")
        goal = goal_from_event(data)
        if not user_id or not goal_id or not goal:
            logger.warning("Bỏ qua exam_goal.created thiếu userId / goalId / targetScore: %s", data)
            return
        reason = "goal_changed" if data.get("reason") == "goal_changed" else "created"
        try:
            await build_and_save_plan(user_id, goal_id, goal, reason)
        except Exception:
            # Không để lỗi làm treo consumer; message vẫn được ack (sự kiện mục tiêu không cần phát lại)
            logger.exception("Lập lộ trình cho %s lỗi", user_id)


async def start_consumer():
    for _ in range(10):
        try:
            connection = await aio_pika.connect_robust(os.getenv("RABBITMQ_URL", "amqp://localhost/"))
            break
        except Exception as e:
            logger.warning("RabbitMQ chưa sẵn sàng, thử lại sau 5s (%s)", e)
            await asyncio.sleep(5)
    else:
        raise Exception("Failed to connect to RabbitMQ after 10 retries")

    channel = await connection.channel()
    queue = await channel.declare_queue("ai_tasks_queue", durable=True)
    logger.info("Đang lắng nghe RabbitMQ trên queue 'ai_tasks_queue'")
    await queue.consume(process_message)
    return connection


async def main():
    conn = await start_consumer()
    try:
        await asyncio.Future()
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
