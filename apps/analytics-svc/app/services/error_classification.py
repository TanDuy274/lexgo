"""Phân loại lỗi rule-based theo §4 R của kế hoạch tổng — dùng chung cho
GET /me/attempts/{id}/report và GET /me/error-profile.

    Sai + nhanh  < 0.5×median                        -> guess_careless (đoán/ẩu)
    Sai + chậm   > 1.5×median, hoặc mastery < 50%     -> knowledge_gap (hổng kiến thức)
    Sai + bình thường + mastery >= 50%                -> slip (lỡ sai)
    Đúng + chậm  > 1.5×median                         -> slow_correct (đúng nhưng chậm)
    Đúng + bình thường                                -> không phải lỗi, không xuất hiện
"""
import statistics
from typing import Optional

from sqlalchemy.orm import Session

from app.models.mastery import AnswerEvent

ERROR_TYPES = ["knowledge_gap", "guess_careless", "slip", "slow_correct"]

# Mốc thời gian tham khảo (giây/câu) khi user chưa đủ lịch sử để tính median cá nhân.
DEFAULT_MEDIAN_SECONDS_BY_PART = {
    1: 8,
    2: 8,
    3: 20,
    4: 20,
    5: 30,
    6: 30,
    7: 35,
}

MIN_HISTORY_FOR_PERSONAL_MEDIAN = 5


def get_personal_median_time(
    db: Session, user_id, part_id: int, exclude_attempt_id=None
) -> float:
    """Median thời gian làm bài của CHÍNH user cho 1 Part, dựa trên answer_events lịch sử.
    Loại trừ attempt đang xét (nếu có) để không tự làm lệch baseline của chính nó.
    Chưa đủ dữ liệu (< 5 câu) thì dùng mốc tham khảo cố định theo Part."""
    query = db.query(AnswerEvent.time_spent_seconds).filter(
        AnswerEvent.user_id == user_id, AnswerEvent.part_id == part_id
    )
    if exclude_attempt_id is not None:
        query = query.filter(AnswerEvent.attempt_id != exclude_attempt_id)
    times = [t for (t,) in query.all() if t is not None]

    if len(times) < MIN_HISTORY_FOR_PERSONAL_MEDIAN:
        return float(DEFAULT_MEDIAN_SECONDS_BY_PART.get(part_id, 30))
    return float(statistics.median(times))


def classify_error(
    is_correct: bool,
    time_spent_seconds: float,
    median_time: float,
    mastery_before_pct: Optional[float],
) -> Optional[str]:
    if not is_correct and time_spent_seconds < 0.5 * median_time:
        return "guess_careless"
    if not is_correct and (
        time_spent_seconds > 1.5 * median_time
        or (mastery_before_pct is not None and mastery_before_pct < 50.0)
    ):
        return "knowledge_gap"
    if not is_correct:
        return "slip"
    if is_correct and time_spent_seconds > 1.5 * median_time:
        return "slow_correct"
    return None  # đúng + tốc độ bình thường -> không phải lỗi, không thuộc bất kỳ nhóm nào
