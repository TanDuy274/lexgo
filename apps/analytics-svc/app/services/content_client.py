"""
Gọi content-svc lấy dữ liệu câu hỏi (docs/api-contracts/content-internal.md) thay cho đọc thẳng schema
content_svc: tên chủ đề ngữ pháp, câu nào thuộc kho đề đo, số câu có sẵn trong kho luyện.
Dùng urllib (như _post_progress của consumer) để khỏi thêm thư viện; kết quả ít đổi nên nhớ ngắn hạn.
"""
import json
import logging
import time
import urllib.request
import uuid

from app.core.config import settings

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 3
TOPIC_TTL = 300
POOL_COUNTS_TTL = 60


class ContentUnavailable(Exception):
    """content-svc không trả lời / trả lỗi."""


def _call(method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(
        f"{settings.content_svc_url}{path}",
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json", "x-internal-secret": settings.internal_secret},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as res:
            return json.loads(res.read() or b"null")
    except Exception as e:  # HTTPError, URLError, timeout
        raise ContentUnavailable(f"content-svc {method} {path}: {e}") from e


_topics: tuple[float, dict[int, str]] | None = None


def grammar_topic_names(topic_ids) -> dict[int, str]:
    """Tên chủ đề ngữ pháp (taxonomy). Lỗi → {} (nơi gọi hiện "Topic N"), không làm hỏng cả trang."""
    global _topics
    if not topic_ids:
        return {}
    if _topics is None or time.monotonic() - _topics[0] > TOPIC_TTL:
        try:
            rows = _call("GET", "/taxonomy/grammar-topics")
            _topics = (time.monotonic(), {int(r["id"]): r["name"] for r in rows})
        except ContentUnavailable as e:
            logger.warning("Không lấy được tên chủ đề: %s", e)
            if _topics is None:
                return {}
    names = _topics[1]
    return {int(i): names[int(i)] for i in set(topic_ids) if int(i) in names}


def exam_pool_ids(question_ids) -> set:
    """Câu thuộc kho đề đo trong `question_ids`. Lỗi → ContentUnavailable (nơi gọi quyết định)."""
    ids = sorted({str(q) for q in question_ids})
    exam: set = set()
    for i in range(0, len(ids), 1000):  # API nhận tối đa 5000 id / lần
        data = _call("POST", "/internal/questions/pools", {"ids": ids[i:i + 1000]})
        exam |= {uuid.UUID(x) for x in data.get("exam", [])}
    return exam


_pool_counts: tuple[float, dict] | None = None


def practice_pool_counts() -> dict | None:
    """{"byPart": {part: n}, "byGrammarTopic": {topic_id: n}} (khóa là chuỗi). Lỗi → None (không lọc gợi ý)."""
    global _pool_counts
    if _pool_counts is not None and time.monotonic() - _pool_counts[0] < POOL_COUNTS_TTL:
        return _pool_counts[1]
    try:
        data = _call("GET", "/internal/questions/practice-pool-counts")
    except ContentUnavailable as e:
        logger.warning("Không lấy được số câu kho luyện: %s", e)
        return _pool_counts[1] if _pool_counts else None
    _pool_counts = (time.monotonic(), data)
    return data


def question_format_ids(question_ids) -> dict[str, list[int]]:
    """Dạng câu (question_formats) của từng câu, qua POST /internal/grading (câu đã xóa vẫn trả).
    Lỗi → ContentUnavailable (script backfill dừng, không ghi gì)."""
    ids = [str(q) for q in question_ids]
    out: dict[str, list[int]] = {}
    for i in range(0, len(ids), 500):
        data = _call("POST", "/internal/grading", {"questionIds": ids[i:i + 500]})
        for qid, q in ((data or {}).get("questions") or {}).items():
            out[qid] = list(q.get("formatIds") or [])
    return out


_formats: tuple[float, dict[int, tuple[str, int | None]]] | None = None


def question_format_names(format_ids) -> dict[int, tuple[str, int | None]]:
    """Tên dạng câu và Part riêng của dạng (taxonomy question_formats; None: dùng chung nhiều Part).
    Lỗi → {} (nơi gọi hiện "Dạng N")."""
    global _formats
    if not format_ids:
        return {}
    if _formats is None or time.monotonic() - _formats[0] > TOPIC_TTL:
        try:
            rows = _call("GET", "/taxonomy/question-formats")
            _formats = (time.monotonic(),
                        {int(r["id"]): (r["name"], (r.get("part") or {}).get("id")) for r in rows})
        except ContentUnavailable as e:
            logger.warning("Không lấy được tên dạng câu: %s", e)
            if _formats is None:
                return {}
    names = _formats[1]
    return {int(i): names[int(i)] for i in set(format_ids) if int(i) in names}
