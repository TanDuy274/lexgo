"""
Mô hình năng lực dạng IRT rút gọn (Elo/Rasch-style), theo đúng công thức ở
docs/ke_hoach_demo_giua_ky.md §4 M. Toàn bộ hàm ở đây là hàm THUẦN (không DB, không I/O) để
unit test độc lập và để `/admin/recompute` replay lại đúng y hệt logic của consumer.

    p = c + (1-c)·σ(θ − b)      c = 0.25 (0.33 cho Part 2 — không có lựa chọn hiển thị)
    b ← b − Kb·(y − p)          Kb = 0.05 (n < 30) / 0.02; b khởi tạo: easy −1, medium 0, hard +1
    mastery_pct = 100·σ(θ − mean_b)

Cập nhật θ và SE (từ 29/09, sau kết quả E1 — scripts/eval/e1_backtest/experiments.py): Elo có K
giảm dần theo lượng thông tin đã có, dạng lọc Kalman / Glicko, thay cho Kθ bậc thang cũ
(0.4 / 0.25 / 0.15 không bao giờ giảm dưới 0.15 → θ dao động mãi quanh giá trị thật, sd ≈ 0.3,
trong khi SE = 1/√Σp(1−p) co về ≈ 0.05 → khoảng tin cậy hẹp gấp ~6 lần thực tế):

    P ← SE² + Q                 (Q: năng lực trôi giữa các buổi học → vẫn theo kịp người đang tiến bộ)
    I = p'² / (p(1−p))          thông tin Fisher của mô hình có đoán mò, p' = (1−c)·σ(1−σ)
    P ← 1 / (1/P + I)
    θ ← θ + P·(y − p)·p' / (p(1−p))
    SE = √P                     (bước cập nhật và SE cùng một nguồn → khoảng tin cậy nhất quán)

Q cộng theo BÀI LÀM, không theo câu (năng lực đổi giữa các buổi học, không đổi giữa 2 câu trong
cùng 1 bài): Q_ATTEMPT rải đều lên DRIFT_SPREAD câu đầu của mỗi chiều trong 1 attempt, để bài chỉ
có 1–2 câu không thổi phồng SE. E1 chọn Q_ATTEMPT = 0.04: ổn trên cả 3 kịch bản năng lực cố định /
tiến bộ chậm / tiến bộ nhanh (Q theo từng câu thì không có giá trị nào ổn cả 3).

Chưa có dữ liệu: θ = 0, SE = 1 (P₀ = 1). Cột `se` của skill_mastery vẫn lưu √P, không đổi schema.
"""
import math
from typing import Optional

THETA_MIN, THETA_MAX = -4.0, 4.0
B_MIN, B_MAX = -4.0, 4.0

DIFFICULTY_INIT_B = {"easy": -1.0, "medium": 0.0, "hard": 1.0}


def _clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def sigmoid(x: float) -> float:
    # Tránh overflow: theta/b đã bị clamp vào [-4,4] nên x không bao giờ quá lớn,
    # nhưng vẫn viết an toàn theo 2 nhánh dấu.
    if x >= 0:
        z = math.exp(-x)
        return 1.0 / (1.0 + z)
    z = math.exp(x)
    return z / (1.0 + z)


def c_for_part(part_id: int) -> float:
    """Part 2 (Question-Response) không có lựa chọn hiển thị để loại trừ bằng mắt,
    nên xác suất đoán đúng khi không biết gì (c) cao hơn các Part khác."""
    return 0.33 if part_id == 2 else 0.25


def prob(theta: float, b: float, c: float) -> float:
    return c + (1 - c) * sigmoid(theta - b)


def k_b(n_responses_before: int) -> float:
    return 0.05 if n_responses_before < 30 else 0.02


def init_b(difficulty: Optional[str]) -> float:
    return DIFFICULTY_INIT_B.get((difficulty or "medium").lower(), 0.0)


def update_b(b: float, n_responses_before: int, y: int, p: float) -> float:
    k = k_b(n_responses_before)
    return _clamp(b - k * (y - p), B_MIN, B_MAX)


PRIOR_SE = 1.0      # SE khi chưa có câu trả lời nào
Q_ATTEMPT = 0.04    # phương sai trôi năng lực mỗi bài làm (scripts/eval/e1_backtest/experiments.py)
DRIFT_SPREAD = 10   # rải Q_ATTEMPT lên 10 câu đầu của mỗi chiều trong 1 bài


def attempt_drift(answers_before_in_attempt: int) -> float:
    """Phần Q cộng trước câu thứ `answers_before_in_attempt` (0-based) của 1 chiều trong 1 attempt."""
    return Q_ATTEMPT / DRIFT_SPREAD if answers_before_in_attempt < DRIFT_SPREAD else 0.0


def p_prime(theta: float, b: float, c: float) -> float:
    """Đạo hàm dp/dθ của mô hình có đoán mò."""
    s = sigmoid(theta - b)
    return (1 - c) * s * (1 - s)


def update_theta_se(
    theta: float, se: Optional[float], y: int, b: float, c: float, drift: float = 0.0
) -> tuple[float, float]:
    """Cập nhật θ và SE sau 1 câu trả lời (công thức ở docstring đầu file). `b` là độ khó câu hỏi
    TRƯỚC khi chính câu trả lời này cập nhật b; `drift` lấy từ attempt_drift()."""
    var = (se if se is not None else PRIOR_SE) ** 2 + drift
    p = prob(theta, b, c)
    d = p_prime(theta, b, c)
    pq = p * (1 - p)
    var = 1.0 / (1.0 / var + d * d / pq)
    new_theta = _clamp(theta + var * (y - p) * d / pq, THETA_MIN, THETA_MAX)
    return new_theta, math.sqrt(var)


def se_from_sum_pq(sum_pq: float) -> float:
    """1/√(tổng độ chính xác) — dùng để gộp SE của nhiều chiều độc lập (vd. SE overall từ các Part)."""
    if sum_pq <= 0:
        return 1.0  # chưa có dữ liệu -> độ bất định tối đa trong thang 0..1
    return 1.0 / math.sqrt(sum_pq)


def mastery_pct(theta: float, mean_b: float) -> float:
    return 100.0 * sigmoid(theta - mean_b)
