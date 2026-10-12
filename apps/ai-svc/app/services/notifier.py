"""
Gửi thông báo trong ứng dụng (chuông ở thanh trên của học viên) qua user-svc `POST /notifications/internal`.
Thông báo chỉ là phần phụ: lỗi mạng / user-svc chưa sẵn sàng thì ghi log rồi bỏ qua, không làm hỏng việc chính.
"""
import logging

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


async def notify(user_id: str, type_: str, title: str, body: str | None = None, link: str | None = None,
                 dedupe_key: str | None = None) -> bool:
    """type_: roadmap_ready | vocab_due | coach_tip | attempt_scored | system. `link` là đường dẫn trong
    ứng dụng ("/journey"). Cùng `dedupe_key` gửi lại thì user-svc bỏ qua. Trả True nếu tạo mới."""
    payload = {"userId": user_id, "type": type_, "title": title, "body": body, "link": link,
               "dedupeKey": dedupe_key}
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(f"{settings.user_svc_url}/notifications/internal",
                                  json={k: v for k, v in payload.items() if v is not None},
                                  headers={"X-Internal-Secret": settings.internal_secret}, timeout=5)
            r.raise_for_status()
            return bool(r.json().get("created"))
    except Exception as e:
        logger.warning("Gửi thông báo '%s' cho %s lỗi: %s", title, user_id, e)
        return False
