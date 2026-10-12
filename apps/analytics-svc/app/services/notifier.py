"""
Gửi thông báo trong ứng dụng (chuông ở thanh trên của học viên) qua user-svc `POST /notifications/internal`.
Chỉ là phần phụ: lỗi mạng / user-svc chưa sẵn sàng thì ghi log rồi bỏ qua, không làm hỏng việc chính.
"""
import asyncio
import json
import logging
import urllib.request
from urllib.parse import urlencode

from app.core.config import settings
from app.services.part_tips import PART_NAMES

logger = logging.getLogger(__name__)


def _post(body: dict) -> dict:
    req = urllib.request.Request(
        f"{settings.user_svc_url}/notifications/internal",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "x-internal-secret": settings.internal_secret},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=5) as res:
        return json.loads(res.read() or b"{}")


async def notify(user_id, type_: str, title: str, body: str | None = None, link: str | None = None,
                 dedupe_key: str | None = None) -> None:
    payload = {"userId": str(user_id), "type": type_, "title": title, "body": body, "link": link,
               "dedupeKey": dedupe_key}
    try:
        await asyncio.to_thread(_post, {k: v for k, v in payload.items() if v is not None})
    except Exception as e:
        logger.warning("Gửi thông báo '%s' cho %s lỗi: %s", title, user_id, e)


async def notify_weak_part(user_id, attempt_id, weak: dict) -> None:
    """Gợi ý luyện thêm Part yếu của bài vừa nộp; bấm vào mở bài luyện đúng Part đó."""
    part_id, name = weak["part_id"], PART_NAMES[weak["part_id"]]
    link = "/practice/targeted?" + urlencode({"type": "part", "id": part_id, "name": f"Part {part_id} · {name}"})
    await notify(
        user_id, "coach_tip",
        f"AI Coach: nên luyện thêm Part {part_id}",
        f"Ở bài vừa làm bạn đúng {weak['correct']}/{weak['total']} câu Part {part_id} ({name}). "
        "Luyện một bài ngắn để củng cố nhé.",
        link, f"weak_part:{attempt_id}",
    )
