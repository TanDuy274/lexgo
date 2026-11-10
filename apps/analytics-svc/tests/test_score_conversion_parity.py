"""raw_to_scaled (dự đoán) phải cho cùng điểm với công thức chấm của practice-svc
(src/modules/scoring/score-formula.ts `linearScaled`), để điểm dự đoán và điểm chấm không lệch."""
import math

from app.services.score_conversion import raw_to_scaled


def practice_linear_scaled(raw100: int) -> int:
    """Chép đúng linearScaled bên TypeScript; Math.round(x) = floor(x + 0.5)."""
    if raw100 <= 0:
        return 5
    return min(495, math.floor(raw100 * 4.95 / 5 + 0.5) * 5)


def test_khop_cong_thuc_cham_cua_practice_moi_raw_0_100():
    for raw in range(0, 101):
        assert raw_to_scaled(raw) == practice_linear_scaled(raw), raw
