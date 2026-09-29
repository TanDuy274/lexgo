"""Unit test cho app/services/prediction.py (dự đoán điểm dùng chung cho /me/prediction, C9, E1)."""
import math

from app.services import mastery, prediction


def test_expected_rate_is_mean_p_not_p_at_mean_b():
    c = 0.25
    bs = [-1.5, 1.5]
    rate = prediction.expected_rate(1.0, bs, c)
    assert math.isclose(rate, (mastery.prob(1.0, -1.5, c) + mastery.prob(1.0, 1.5, c)) / 2)
    assert not math.isclose(rate, mastery.prob(1.0, 0.0, c))


def test_expected_rate_without_questions_uses_b_zero():
    assert math.isclose(prediction.expected_rate(0.5, [], 0.25), mastery.prob(0.5, 0.0, 0.25))


def test_combine_independent_is_narrower_than_summing_bounds():
    items = [(50.0, 40.0, 60.0), (30.0, 20.0, 40.0)]
    point, low, high = prediction.combine_independent(items)
    assert point == 80.0
    assert math.isclose(point - low, math.hypot(10, 10))
    assert low > 40.0 + 20.0 and high < 60.0 + 40.0


def test_skill_prediction_interval_contains_point_and_shrinks_with_se():
    parts = {5, 6, 7}
    b = {5: [0.0] * 10, 6: [0.2] * 10, 7: [-0.1] * 10}
    wide = prediction.skill_prediction(parts, {p: (0.5, 0.8) for p in parts}, b)
    narrow = prediction.skill_prediction(parts, {p: (0.5, 0.1) for p in parts}, b)
    for s in (wide, narrow):
        assert s["low"] <= s["point"] <= s["high"]
    assert narrow["high"] - narrow["low"] < wide["high"] - wide["low"]


def test_total_prediction_adds_points():
    total = prediction.total_prediction(
        {"point": 300, "low": 260, "high": 340}, {"point": 250, "low": 200, "high": 300}
    )
    assert total["point"] == 550
    assert total["low"] > 260 + 200 and total["high"] < 340 + 300
    assert total["low"] % 5 == 0 and total["high"] % 5 == 0
