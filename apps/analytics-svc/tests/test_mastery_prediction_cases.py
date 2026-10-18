"""F4 – Cập nhật mức thành thạo và dự đoán điểm (app/services/mastery.py: update_theta_se;
app/services/prediction.py: skill_prediction, total_prediction; app/services/score_conversion.py: raw_to_scaled).

Mỗi test là một ca UTCID trong scripts/testing/specs/F4.json (sheet F4_MasteryDuDoan của docs/testing/Lexgo_TestCase.xlsx);
sửa ca ở một bên thì sửa cả hai. Khác test_mastery.py / test_prediction.py (kiểm tính chất: tăng / giảm / hội tụ),
file này chốt giá trị cụ thể của từng ca; ca nào trùng ý với test cũ thì ghi ở docstring của ca.

Chạy: cd apps/analytics-svc && pytest tests/test_mastery_prediction_cases.py -v
"""
import pytest

from app.services import mastery, prediction
from app.services.score_conversion import raw_to_scaled
from app.services.toeic_format import LISTENING_PARTS, READING_PARTS

C5 = mastery.c_for_part(5)  # 0.25
C2 = mastery.c_for_part(2)  # 0.33
B10 = {pid: [0.0] * 10 for pid in range(1, 8)}  # mỗi Part 10 câu đã gặp, độ khó b = 0


def update(theta, se, y, b, c=C5, drift=0.0):
    new_theta, new_se = mastery.update_theta_se(theta, se, y, b, c, drift)
    return round(new_theta, 4), round(new_se, 4)


def predict(parts, theta, se):
    return prediction.skill_prediction(parts, {p: (theta, se) for p in parts}, B10)


def interval(point, low, high):
    return {"point": point, "low": low, "high": high}


# ─── update_theta_se ─────────────────────────────────────────────────────────

def test_utcid01_correct_answer_raises_theta():
    """Trùng ý test_mastery.py::test_correct_answer_increases_theta."""
    assert update(0.0, 0.5, 1, 0.0) == (0.0723, 0.4909)


def test_utcid02_wrong_answer_lowers_theta():
    """Trùng ý test_mastery.py::test_wrong_answer_decreases_theta."""
    assert update(0.0, 0.5, 0, 0.0) == (-0.1205, 0.4909)


def test_utcid03_first_answer_starts_from_prior_se():
    """Trùng ý test_mastery.py::test_first_answer_starts_from_prior_se."""
    assert update(0.0, None, 1, 0.0) == (0.2609, 0.9325)
    assert update(0.0, None, 1, 0.0) == update(0.0, mastery.PRIOR_SE, 1, 0.0)


def test_utcid04_correct_on_hard_question_raises_theta_more():
    assert update(0.0, 0.5, 1, 1.0) == (0.0799, 0.4946)
    assert update(0.0, 0.5, 1, 1.0)[0] > update(0.0, 0.5, 1, 0.0)[0]


def test_utcid05_theta_stays_at_upper_bound():
    """Trùng ý test_mastery.py::test_theta_clamps_at_bounds (nhánh trần)."""
    assert update(mastery.THETA_MAX, 0.5, 1, -4.0) == (4.0, 0.5)


def test_utcid06_theta_stays_at_lower_bound():
    """Trùng ý test_mastery.py::test_theta_clamps_at_bounds (nhánh sàn)."""
    assert update(mastery.THETA_MIN, 0.5, 0, 4.0) == (-4.0, 0.5)


def test_utcid07_attempt_drift_keeps_se_larger():
    assert mastery.attempt_drift(0) == pytest.approx(0.004)
    with_drift = update(0.0, 0.5, 1, 0.0, drift=mastery.attempt_drift(0))
    assert with_drift == (0.0734, 0.4946)
    assert with_drift[1] > update(0.0, 0.5, 1, 0.0)[1]


def test_utcid08_part2_guessing_raises_theta_less():
    assert update(0.0, 0.5, 1, 0.0, c=C2) == (0.061, 0.4923)
    assert update(0.0, 0.5, 1, 0.0, c=C2)[0] < update(0.0, 0.5, 1, 0.0, c=C5)[0]


def test_utcid09_zero_se_raises_zero_division():
    # SE = 0 không sinh ra được từ công thức (P > 0; cột se làm tròn 3 số, drift giữ SE ≥ ~0,1) → ghi nhận hành vi
    with pytest.raises(ZeroDivisionError):
        mastery.update_theta_se(0.0, 0.0, 1, 0.0, C5)


# ─── skill_prediction / total_prediction ─────────────────────────────────────

def test_utcid10_listening_without_data_has_wide_interval():
    assert prediction.skill_prediction(LISTENING_PARTS, {}, {}) == interval(315, 255, 370)


def test_utcid11_reading_without_data_has_wide_interval():
    assert prediction.skill_prediction(READING_PARTS, {}, {}) == interval(310, 240, 375)


def test_utcid12_reading_large_se():
    """Trùng ý test_prediction.py::test_skill_prediction_interval_contains_point_and_shrinks_with_se (SE lớn)."""
    assert predict(READING_PARTS, 0.0, 0.8) == interval(310, 255, 365)


def test_utcid13_reading_small_se_narrower_interval():
    """Trùng ý test_prediction.py::test_skill_prediction_interval_contains_point_and_shrinks_with_se (SE nhỏ)."""
    assert predict(READING_PARTS, 0.0, 0.1) == interval(310, 300, 315)


def test_utcid14_listening_theta_1():
    assert predict(LISTENING_PARTS, 1.0, 0.3) == interval(400, 380, 410)


def test_utcid15_theta_at_upper_bound_gives_490():
    # p < 1 cả khi θ = 4 (b = 0): 100 × p ≈ 98,9 câu → 490, không chạm 495
    assert predict(READING_PARTS, mastery.THETA_MAX, 0.1) == interval(490, 490, 490)


def test_utcid16_theta_at_lower_bound_floor_from_guessing():
    # θ = −4 vẫn còn xác suất đoán đúng c = 0,25 → khoảng 26 câu → 130
    assert predict(READING_PARTS, mastery.THETA_MIN, 0.1) == interval(130, 130, 130)


def test_utcid17_missing_parts_treated_as_no_data():
    # Chỉ có Part 5; Part 6, 7 chưa có dữ liệu → θ = 0, SE = PRIOR_SE
    got = prediction.skill_prediction(READING_PARTS, {5: (1.0, 0.2)}, B10)
    assert got == interval(335, 275, 395)


def test_utcid18_total_from_listening_and_reading():
    listening = predict(LISTENING_PARTS, 1.0, 0.3)
    reading = predict(READING_PARTS, 0.0, 0.1)
    assert prediction.total_prediction(listening, reading) == interval(710, 690, 720)


def test_utcid19_total_interval_combined_by_root_sum_square():
    """Trùng ý test_prediction.py::test_total_prediction_adds_points."""
    total = prediction.total_prediction(interval(300, 260, 340), interval(250, 200, 300))
    assert total == interval(550, 485, 615)  # 550 ± √(40² + 50²) ≈ 550 ± 64 → làm tròn bội 5


# ─── raw_to_scaled: số câu đúng kỳ vọng → điểm 5–495 ─────────────────────────
# Qua skill_prediction không bao giờ chạm 2 biên (θ = −4 vẫn ≈ 26 câu, θ = 4 vẫn < 100 câu) → kiểm trực tiếp.

def test_utcid20_raw_zero_gives_floor_5():
    assert raw_to_scaled(0) == 5
    assert raw_to_scaled(-3) == 5


def test_utcid21_tiny_raw_rounds_to_0_but_floor_is_5():
    assert raw_to_scaled(0.4) == 5  # 0,4 × 4,95 ≈ 2 → bội 5 gần nhất là 0 → sàn 5


def test_utcid22_raw_rounded_to_multiple_of_5():
    assert raw_to_scaled(50.4) == 250  # 50,4 × 4,95 ≈ 249


def test_utcid23_raw_above_100_capped_at_495():
    assert raw_to_scaled(100) == 495
    assert raw_to_scaled(101) == 495
