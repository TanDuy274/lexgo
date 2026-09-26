"""
Mô hình năng lực dạng IRT rút gọn (Elo/Rasch-style), theo đúng công thức ở
docs/ke_hoach_demo_giua_ky.md §4 M. Toàn bộ hàm ở đây là hàm THUẦN (không DB, không I/O) để
unit test độc lập và để `/admin/recompute` replay lại đúng y hệt logic của consumer.

    p = c + (1-c)·σ(θ − b)      c = 0.25 (0.33 cho Part 2 — không có lựa chọn hiển thị)
    θ ← θ + Kθ·(y − p)          Kθ = 0.4 / 0.25 / 0.15 theo n < 20 / < 60 / ≥ 60
    b ← b − Kb·(y − p)          Kb = 0.05 (n < 30) / 0.02; b khởi tạo: easy −1, medium 0, hard +1
    SE = 1/√Σp(1−p)             mastery_pct = 100·σ(θ − mean_b)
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


def k_theta(n_answers_before: int) -> float:
    if n_answers_before < 20:
        return 0.4
    if n_answers_before < 60:
        return 0.25
    return 0.15


def k_b(n_responses_before: int) -> float:
    return 0.05 if n_responses_before < 30 else 0.02


def init_b(difficulty: Optional[str]) -> float:
    return DIFFICULTY_INIT_B.get((difficulty or "medium").lower(), 0.0)


def update_theta(theta: float, n_answers_before: int, y: int, p: float) -> float:
    k = k_theta(n_answers_before)
    return _clamp(theta + k * (y - p), THETA_MIN, THETA_MAX)


def update_b(b: float, n_responses_before: int, y: int, p: float) -> float:
    k = k_b(n_responses_before)
    return _clamp(b - k * (y - p), B_MIN, B_MAX)


def accumulate_sum_pq(prev_se: Optional[float], p: float) -> float:
    """SE được lưu ở DB dưới dạng 1 cột duy nhất (đúng schema kế hoạch), không có cột
    sum_pq riêng. Suy ngược sum_pq = 1/se^2 từ SE trước đó rồi cộng dồn — O(1) mỗi lần
    cập nhật, và /admin/recompute chỉ cần replay lại đúng chuỗi này từ đầu (se=None) để
    ra kết quả nhất quán."""
    prev_sum = (1.0 / (prev_se ** 2)) if prev_se else 0.0
    return prev_sum + p * (1 - p)


def se_from_sum_pq(sum_pq: float) -> float:
    if sum_pq <= 0:
        return 1.0  # chưa có dữ liệu -> độ bất định tối đa trong thang 0..1
    return 1.0 / math.sqrt(sum_pq)


def mastery_pct(theta: float, mean_b: float) -> float:
    return 100.0 * sigmoid(theta - mean_b)
