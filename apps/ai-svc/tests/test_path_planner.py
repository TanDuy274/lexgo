"""F2 – Sinh lộ trình cá nhân hóa (app/services/path_planner.py: select_stages, tasks_per_stage, weeks_left).

Mỗi test là một ca UTCID trong scripts/testing/specs/F2.json (sheet F2_LoTrinh của docs/testing/Lexgo_TestCase.xlsx);
sửa ca ở một bên thì sửa cả hai. Chỉ test phần chọn nội dung (thuần), không gọi LLM / dịch vụ.

Chạy: cd apps/ai-svc && pytest tests/test_path_planner.py -v
"""
from datetime import date

import pytest

from app.services.path_planner import select_stages, weeks_left

TODAY = date(2026, 10, 17)


def weak(dim_id: int = 5, mastery: float = 38, difficulty: str = "medium", n_questions: int | None = 12) -> dict:
    """Một next-action (phần yếu) như learning-profile C1 trả về."""
    suggested = {"difficulty": difficulty}
    if n_questions is not None:
        suggested["n_questions"] = n_questions
    return {"dimension_type": "part", "dimension_id": dim_id, "name": f"Part {dim_id}", "mastery_pct": mastery,
            "suggested": suggested, "reasons": [f"Đúng {mastery}%"]}


def strength(dim_id: int = 2, mastery: float = 85) -> dict:
    return {"dimension_type": "part", "dimension_id": dim_id, "name": f"Part {dim_id}", "mastery_pct": mastery,
            "n_answers": 40}


def profile(actions=(), strengths=()) -> dict:
    return {"next_actions": {"actions": list(actions)}, "strengths": {"strengths": list(strengths)}}


def weak_stages(stages):
    return [s for s in stages if s["kind"] == "weak"]


def keep_stage(stages):
    return next((s for s in stages if s["kind"] == "keep"), None)


def difficulties(stage):
    return [t["difficulty"] for t in stage["tasks"]]


def targets(stage):
    return [t["target_mastery_pct"] for t in stage["tasks"]]


def test_utcid01_one_weak_part_three_tasks():
    stages = select_stages(profile([weak()]), 60)
    assert len(stages) == 1
    (s,) = stages
    assert difficulties(s) == ["medium", "hard", "hard"]
    assert targets(s) == [41.3, 44.7, 48.0]
    assert [t["n_questions"] for t in s["tasks"]] == [12, 12, 12]
    assert keep_stage(stages) is None
    assert weeks_left("2026-10-27", TODAY) == 2


def test_utcid02_no_daily_minutes_and_no_exam_date():
    stages = select_stages(profile([weak()]), None)
    assert len(stages) == 1
    assert difficulties(stages[0]) == ["medium", "hard", "hard"]
    assert targets(stages[0]) == [41.3, 44.7, 48.0]
    assert weeks_left(None, TODAY) == 4


def test_utcid03_29_minutes_gives_two_tasks_exam_today():
    (s,) = select_stages(profile([weak()]), 29)
    assert difficulties(s) == ["medium", "hard"]
    assert targets(s) == [43.0, 48.0]
    assert weeks_left("2026-10-17", TODAY) == 1


def test_utcid04_30_minutes_gives_three_tasks_exam_in_7_days():
    (s,) = select_stages(profile([weak()]), 30)
    assert difficulties(s) == ["medium", "hard", "hard"]
    assert weeks_left("2026-10-24", TODAY) == 1


def test_utcid05_20_minutes_gives_two_tasks_exam_in_8_days():
    (s,) = select_stages(profile([weak()]), 20)
    assert difficulties(s) == ["medium", "hard"]
    assert targets(s) == [43.0, 48.0]
    assert weeks_left("2026-10-25", TODAY) == 2


def test_utcid06_at_most_three_weak_stages():
    stages = select_stages(profile([weak(dim_id=i) for i in range(1, 6)]), 60)
    assert len(stages) == 3
    assert [s["dim"]["dimension_id"] for s in stages] == [1, 2, 3]  # 3 phần yếu nhất (theo thứ tự next-actions)
    assert all(len(s["tasks"]) == 3 for s in stages)
    assert weeks_left(None, TODAY) == 4


def test_utcid07_easy_steps_up_only_one_level():
    (s,) = select_stages(profile([weak(difficulty="easy")]), 60)
    assert difficulties(s) == ["easy", "medium", "medium"]
    assert targets(s) == [41.3, 44.7, 48.0]


def test_utcid08_hard_stays_at_top_of_ladder():
    (s,) = select_stages(profile([weak(difficulty="hard")]), 60)
    assert difficulties(s) == ["hard", "hard", "hard"]


def test_utcid09_unknown_difficulty_raises():
    with pytest.raises(ValueError):
        select_stages(profile([weak(difficulty="expert")]), 60)
    assert weeks_left("abc", TODAY) == 4


def test_utcid10_missing_n_questions_defaults_to_10():
    (s,) = select_stages(profile([weak(n_questions=None)]), 60)
    assert [t["n_questions"] for t in s["tasks"]] == [10, 10, 10]


def test_utcid11_baseline_80_reaches_cap_exactly():
    (s,) = select_stages(profile([weak(mastery=80)]), 60)
    assert targets(s) == [83.3, 86.7, 90.0]


def test_utcid12_baseline_81_capped_at_90():
    (s,) = select_stages(profile([weak(mastery=81)]), 60)
    assert targets(s) == [84.0, 87.0, 90.0]


def test_utcid13_weak_part_plus_distinct_strength_adds_keep_stage():
    stages = select_stages(profile([weak(mastery=85)], [strength(dim_id=2, mastery=85)]), 60)
    assert len(stages) == 2
    assert targets(weak_stages(stages)[0]) == [86.7, 88.3, 90.0]
    keep = keep_stage(stages)
    assert keep["dim"]["dimension_id"] == 2
    assert [(t["difficulty"], t["n_questions"], t["target_mastery_pct"]) for t in keep["tasks"]] == [("hard", 10, 90)]


def test_utcid14_new_learner_gets_no_stage():
    assert select_stages(profile(), 60) == []
    assert select_stages({}, 60) == []  # learning-profile thiếu hẳn hai khóa cũng không lỗi


def test_utcid15_only_strength_gives_keep_stage():
    stages = select_stages(profile([], [strength(mastery=85)]), 60)
    assert len(stages) == 1
    assert stages[0]["kind"] == "keep"
    assert [(t["difficulty"], t["n_questions"], t["target_mastery_pct"]) for t in stages[0]["tasks"]] == [("hard", 10, 90)]


def test_utcid16_strength_same_dimension_as_weak_part_is_skipped():
    # Profile có ĐÚNG 1 điểm mạnh và nó trùng chiều với phần yếu → không có chiều nào khác để "giữ phong độ"
    stages = select_stages(profile([weak(dim_id=5)], [strength(dim_id=5, mastery=85)]), 60)
    assert len(stages) == 1
    assert keep_stage(stages) is None
    assert weeks_left("2026-10-01", TODAY) == 1


def test_utcid17_strength_95_task_target_differs_from_facts():
    (s,) = select_stages(profile([], [strength(mastery=95)]), 60)
    assert s["kind"] == "keep"
    # Task giữ mục tiêu = mức hiện tại (95), còn facts (gửi LLM đặt tên chặng) bị chặn trần 90
    assert s["tasks"][0]["target_mastery_pct"] == 95.0
    assert s["facts"]["target_pct"] == 90
