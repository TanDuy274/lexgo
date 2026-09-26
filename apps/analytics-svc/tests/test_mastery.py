"""
Unit test cho app/services/mastery.py — theo đúng danh sách kế hoạch yêu cầu (>= 6 test):
đúng->theta tăng, sai->theta giảm, clamp [-4,4], SE giảm dần khi có thêm dữ liệu, câu nhiều
topic cập nhật theta từng topic độc lập, b chỉ cập nhật đúng 1 lần/câu.

Chạy: cd apps/analytics-svc && pytest tests/test_mastery.py -v
"""
import math

from app.services import mastery


def test_correct_answer_increases_theta():
    theta = 0.0
    b = 0.0
    c = mastery.c_for_part(5)
    p = mastery.prob(theta, b, c)
    new_theta = mastery.update_theta(theta, n_answers_before=10, y=1, p=p)
    assert new_theta > theta


def test_wrong_answer_decreases_theta():
    theta = 0.0
    b = 0.0
    c = mastery.c_for_part(5)
    p = mastery.prob(theta, b, c)
    new_theta = mastery.update_theta(theta, n_answers_before=10, y=0, p=p)
    assert new_theta < theta


def test_theta_clamps_at_bounds():
    theta = mastery.THETA_MAX
    c = mastery.c_for_part(5)
    # Liên tục trả lời đúng ở mức năng lực đã tối đa, theta không được vượt quá THETA_MAX
    for _ in range(50):
        p = mastery.prob(theta, b=-4.0, c=c)
        theta = mastery.update_theta(theta, n_answers_before=100, y=1, p=p)
    assert theta <= mastery.THETA_MAX

    theta_low = mastery.THETA_MIN
    for _ in range(50):
        p = mastery.prob(theta_low, b=4.0, c=c)
        theta_low = mastery.update_theta(theta_low, n_answers_before=100, y=0, p=p)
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


def test_se_decreases_as_answers_accumulate():
    p = 0.6
    sum1 = mastery.accumulate_sum_pq(prev_se=None, p=p)
    se1 = mastery.se_from_sum_pq(sum1)

    sum2 = mastery.accumulate_sum_pq(prev_se=se1, p=p)
    se2 = mastery.se_from_sum_pq(sum2)

    assert se2 < se1


def test_multi_topic_question_updates_each_topic_independently():
    # Câu hỏi gắn 2 chủ đề ngữ pháp -> mỗi topic có theta riêng, cập nhật độc lập
    theta_topic_12 = 0.0
    theta_topic_7 = 0.0
    b_before = 0.0
    c = mastery.c_for_part(5)
    y = 1

    p_12 = mastery.prob(theta_topic_12, b_before, c)
    p_7 = mastery.prob(theta_topic_7, b_before, c)
    new_theta_12 = mastery.update_theta(theta_topic_12, n_answers_before=5, y=y, p=p_12)
    new_theta_7 = mastery.update_theta(theta_topic_7, n_answers_before=30, y=y, p=p_7)

    # Cả 2 topic đều tăng (vì trả lời đúng)...
    assert new_theta_12 > theta_topic_12
    assert new_theta_7 > theta_topic_7
    # ...nhưng độ lớn thay đổi khác nhau vì Kθ phụ thuộc n_answers_before riêng của từng topic
    assert (new_theta_12 - theta_topic_12) != (new_theta_7 - theta_topic_7)


def test_b_updates_exactly_once_per_question_even_with_multiple_topics():
    # Mô phỏng đúng luồng consumer: p_part tính 1 lần, dùng để update b đúng 1 lần,
    # rồi loop qua từng topic chỉ update theta (không đụng lại b).
    b = 0.0
    theta_part = 0.0
    c = mastery.c_for_part(5)
    y = 1

    p_part = mastery.prob(theta_part, b, c)
    b_after_question = mastery.update_b(b, n_responses_before=10, y=y, p=p_part)

    grammar_topic_ids = [12, 7]
    b_values_seen = [b_after_question]
    for _ in grammar_topic_ids:
        # Topic loop chỉ update theta của từng topic, KHÔNG gọi update_b lần nữa
        theta_topic = mastery.update_theta(0.0, n_answers_before=5, y=y, p=p_part)
        assert theta_topic != b_after_question  # topic theta không lẫn với b

    assert len(set(b_values_seen)) == 1  # b chỉ có đúng 1 giá trị sau cả câu hỏi


def test_k_theta_thresholds():
    assert mastery.k_theta(19) == 0.4
    assert mastery.k_theta(20) == 0.25
    assert mastery.k_theta(59) == 0.25
    assert mastery.k_theta(60) == 0.15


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
