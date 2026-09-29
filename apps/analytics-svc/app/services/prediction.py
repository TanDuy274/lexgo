"""
Dự đoán điểm TOEIC từ θ/SE của từng Part — hàm thuần, dùng chung cho /me/prediction, C9
(/me/prediction/history) và E1 (scripts/eval/e1_backtest), để ba nơi luôn tính giống nhau.

Hai điểm sửa sau E1 (29/09):
- Điểm kỳ vọng của một Part = số câu × TRUNG BÌNH p qua các câu của Part đó, không phải p tại b
  trung bình (σ cong nên hai cách lệch 5–15 điểm mỗi kỹ năng).
- Mỗi Part có θ ước lượng riêng, sai số độc lập → nửa khoảng tin cậy gộp theo √Σ(nửa khoảng²),
  không cộng thẳng cận dưới/cận trên (cộng thẳng coi mọi sai số cùng chiều → khoảng rộng quá).
  Listening và Reading gộp thành điểm tổng cũng theo cách này.
"""
import math
from typing import Iterable, Optional

from app.services import mastery
from app.services.score_conversion import raw_to_scaled
from app.services.toeic_format import PART_QUESTION_COUNTS

Z80 = 1.28  # khoảng tin cậy 80%

Interval = tuple[float, float, float]  # (điểm, cận dưới, cận trên)


def expected_rate(theta: float, b_values: list[float], c: float) -> float:
    """Tỷ lệ đúng kỳ vọng trên các câu có độ khó `b_values` (chưa có câu nào: coi b = 0)."""
    if not b_values:
        return mastery.prob(theta, 0.0, c)
    return sum(mastery.prob(theta, b, c) for b in b_values) / len(b_values)


def raw_interval(
    theta: float, se: Optional[float], b_values: list[float], c: float, n_questions: int
) -> Interval:
    """Số câu đúng kỳ vọng trên `n_questions` câu, kèm khoảng θ ± 1.28·SE."""
    se = se if se is not None else mastery.PRIOR_SE
    theta_lo = max(mastery.THETA_MIN, theta - Z80 * se)
    theta_hi = min(mastery.THETA_MAX, theta + Z80 * se)
    return tuple(n_questions * expected_rate(t, b_values, c) for t in (theta, theta_lo, theta_hi))


def combine_independent(items: Iterable[Interval]) -> Interval:
    items = list(items)
    point = sum(p for p, _, _ in items)
    low = point - math.sqrt(sum((p - lo) ** 2 for p, lo, _ in items))
    high = point + math.sqrt(sum((hi - p) ** 2 for p, _, hi in items))
    return point, low, high


def _round5(x: float) -> int:
    return int(round(x / 5) * 5)


def skill_prediction(
    part_ids: Iterable[int],
    states: dict[int, tuple[float, Optional[float]]],
    b_values: dict[int, list[float]],
) -> dict:
    """Điểm 1 kỹ năng (5–495). `states`: part_id → (θ, SE); Part chưa có dữ liệu thì θ = 0,
    SE = PRIOR_SE (khoảng tin cậy rộng, đúng với việc chưa biết gì)."""
    point, low, high = combine_independent(
        raw_interval(
            *states.get(pid, (0.0, None)),
            b_values.get(pid, []),
            mastery.c_for_part(pid),
            PART_QUESTION_COUNTS[pid],
        )
        for pid in part_ids
    )
    return {"point": raw_to_scaled(point), "low": raw_to_scaled(low), "high": raw_to_scaled(high)}


def total_prediction(listening: dict, reading: dict) -> dict:
    point, low, high = combine_independent(
        (s["point"], s["low"], s["high"]) for s in (listening, reading)
    )
    return {"point": int(point), "low": _round5(low), "high": _round5(high)}
