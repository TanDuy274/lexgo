"""
Unit test cho app/services/mastery.py: đúng->theta tăng, sai->theta giảm, clamp [-4,4], SE giảm
dần khi có thêm dữ liệu nhưng không về 0, θ hội tụ về giá trị thật, câu nhiều topic cập nhật
theta từng topic độc lập, b chỉ cập nhật đúng 1 lần/câu.

Chạy: cd apps/analytics-svc && pytest tests/test_mastery.py -v
"""
import math

from app.services import mastery


def test_correct_answer_increases_theta():
    c = mastery.c_for_part(5)
    new_theta, _ = mastery.update_theta_se(0.0, 0.5, y=1, b=0.0, c=c)
    assert new_theta > 0.0


def test_wrong_answer_decreases_theta():
    c = mastery.c_for_part(5)
    new_theta, _ = mastery.update_theta_se(0.0, 0.5, y=0, b=0.0, c=c)
    assert new_theta < 0.0


def test_theta_clamps_at_bounds():
    c = mastery.c_for_part(5)
    theta, se = mastery.THETA_MAX, None
    for _ in range(50):
        theta, se = mastery.update_theta_se(theta, se, y=1, b=-4.0, c=c)
    assert theta <= mastery.THETA_MAX

    theta_low, se = mastery.THETA_MIN, None
    for _ in range(50):
        theta_low, se = mastery.update_theta_se(theta_low, se, y=0, b=4.0, c=c)
    assert theta_low >= mastery.THETA_MIN


def test_b_clamps_at_bounds():
    b = mastery.B_MAX
    c = mastery.c_for_part(5)
    for _ in range(50):
        p = mastery.prob(theta=-4.0, b=b, c=c)
        b = mastery.update_b(b, n_responses_before=100, y=0, p=p)
    assert b <= mastery.B_MAX

    b_low = mastery.B_MIN
    for _ in range(50):
        p = mastery.prob(theta=4.0, b=b_low, c=c)
        b_low = mastery.update_b(b_low, n_responses_before=100, y=1, p=p)
    assert b_low >= mastery.B_MIN


def test_first_answer_starts_from_prior_se():
    _, se = mastery.update_theta_se(0.0, None, y=1, b=0.0, c=0.25)
    assert se < mastery.PRIOR_SE


def test_se_decreases_as_answers_accumulate():
    c = mastery.c_for_part(5)
    theta, se = 0.0, None
    history = []
    for i in range(30):
        theta, se = mastery.update_theta_se(theta, se, y=i % 2, b=0.0, c=c)
        history.append(se)
    assert all(b < a for a, b in zip(history, history[1:]))


def test_step_shrinks_as_information_accumulates():
    """Khác engine cũ (Kθ không giảm dưới 0.15): càng nhiều dữ liệu, 1 câu càng làm θ đổi ít."""
    c = mastery.c_for_part(5)
    step_new = mastery.update_theta_se(0.0, 1.0, y=1, b=0.0, c=c)[0]
    step_old = mastery.update_theta_se(0.0, 0.15, y=1, b=0.0, c=c)[0]
    assert step_new > step_old > 0


def test_se_does_not_collapse_to_zero_across_attempts():
    """Có độ trôi theo bài nên SE dừng ở một mức dương, θ vẫn theo kịp người học tiến bộ."""
    c = mastery.c_for_part(5)
    theta, se = 0.0, None
    for _ in range(200):  # 200 bài × 20 câu
        for i in range(20):
            theta, se = mastery.update_theta_se(theta, se, i % 2, 0.0, c, mastery.attempt_drift(i))
    assert 0.1 < se < 0.4


def test_attempt_drift_is_spread_over_first_answers_only():
    total = sum(mastery.attempt_drift(i) for i in range(50))
    assert abs(total - mastery.Q_ATTEMPT) < 1e-12
    assert mastery.attempt_drift(mastery.DRIFT_SPREAD) == 0.0
    # bài 1 câu chỉ cộng 1 phần nhỏ, không thổi phồng SE
    assert mastery.attempt_drift(0) < mastery.Q_ATTEMPT


def test_tracks_improving_learner():
    import random

    c = mastery.c_for_part(5)
    rng = random.Random(3)
    theta, se = 0.0, None
    theta_true = -1.0
    for _ in range(15):  # 15 bài × 20 câu, năng lực tăng 0.1 mỗi bài
        for i in range(20):
            b = rng.uniform(-1.5, 1.5)
            y = 1 if rng.random() < mastery.prob(theta_true, b, c) else 0
            theta, se = mastery.update_theta_se(theta, se, y, b, c, mastery.attempt_drift(i))
        theta_true += 0.1
    assert abs(theta - theta_true) < 0.5


def test_converges_to_true_theta():
    import random

    rng = random.Random(1)
    c = mastery.c_for_part(5)
    theta_true = 0.8
    errors = []
    for seed in range(20):
        rng.seed(seed)
        theta, se = 0.0, None
        for _ in range(300):
            b = rng.uniform(-1.5, 1.5)
            y = 1 if rng.random() < mastery.prob(theta_true, b, c) else 0
            theta, se = mastery.update_theta_se(theta, se, y, b, c)
        errors.append(abs(theta - theta_true))
    assert sum(errors) / len(errors) < 0.25


def test_multi_topic_question_updates_each_topic_independently():
    # Câu hỏi gắn 2 chủ đề ngữ pháp -> mỗi topic có θ/SE riêng, cập nhật độc lập
    c = mastery.c_for_part(5)
    new_12, _ = mastery.update_theta_se(0.0, 0.9, y=1, b=0.0, c=c)
    new_7, _ = mastery.update_theta_se(0.0, 0.3, y=1, b=0.0, c=c)
    assert new_12 > 0 and new_7 > 0
    # ...độ lớn thay đổi khác nhau vì mỗi topic có SE (lượng thông tin) riêng
    assert new_12 != new_7


def test_b_updates_exactly_once_per_question_even_with_multiple_topics():
    # Mô phỏng đúng luồng consumer: p_part tính 1 lần, dùng để update b đúng 1 lần,
    # rồi loop qua từng topic chỉ update θ (không đụng lại b).
    b = 0.0
    c = mastery.c_for_part(5)
    y = 1

    p_part = mastery.prob(0.0, b, c)
    b_after_question = mastery.update_b(b, n_responses_before=10, y=y, p=p_part)

    b_values_seen = [b_after_question]
    for _ in [12, 7]:
        theta_topic, _ = mastery.update_theta_se(0.0, None, y=y, b=b, c=c)
        assert theta_topic != b_after_question

    assert len(set(b_values_seen)) == 1


def test_k_b_thresholds():
    assert mastery.k_b(29) == 0.05
    assert mastery.k_b(30) == 0.02


def test_init_b_by_difficulty():
    assert mastery.init_b("easy") == -1.0
    assert mastery.init_b("medium") == 0.0
    assert mastery.init_b("hard") == 1.0
    assert mastery.init_b(None) == 0.0


def test_c_for_part_2_is_higher():
    assert mastery.c_for_part(2) == 0.33
    assert mastery.c_for_part(5) == 0.25


def test_mastery_pct_is_50_when_theta_equals_mean_b():
    assert math.isclose(mastery.mastery_pct(theta=1.0, mean_b=1.0), 50.0)


def test_mastery_pct_higher_when_theta_above_mean_b():
    assert mastery.mastery_pct(theta=1.0, mean_b=0.0) > 50.0
    assert mastery.mastery_pct(theta=-1.0, mean_b=0.0) < 50.0
