"""F2 – Sinh lộ trình cá nhân hóa (app/services/path_planner.py): chọn chặng (select_stages, tasks_per_stage,
weeks_left), nghe chép đầu chặng nghe (pick_dictation, add_dictation_tasks), đặt tên chặng (name_stages, LLM lỗi thì
template) và giới hạn lập lại thủ công (claim_manual_replan).

Mỗi test là một ca UTCID trong scripts/testing/specs/F2.json (sheet F2_LoTrinh của docs/testing/Lexgo_TestCase.xlsx);
sửa ca ở một bên thì sửa cả hai. Không gọi LLM / dịch vụ thật: LLM và đồng hồ được giả lập bằng monkeypatch.

Chạy: cd apps/ai-svc && pytest tests/test_path_planner.py -v
"""
from datetime import date

import json

import pytest

from app.services import path_planner
from app.services.path_planner import (add_dictation_tasks, claim_manual_replan, name_stages, select_stages,
                                       template_texts, weeks_left)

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


# ─── Nghe chép đầu chặng nghe ────────────────────────────────────────────────

def dictation_test(test_id: str, part: int, sentences: int, done: int = 0) -> dict:
    """Một đề trong danh mục nghe chép (content-svc /internal/dictation/catalog)."""
    return {"id": test_id, "parts": [{"partId": part, "sentences": sentences, "progress": {"done": done}}]}


def listening_stages(dim: dict | None = None) -> list[dict]:
    return select_stages(profile([dim or weak(dim_id=3)]), 60)


def dictation_task(stage: dict) -> dict | None:
    first = stage["tasks"][0]
    return first if first["task_type"] == "dictation" else None


def test_utcid18_weak_listening_part_starts_with_dictation():
    stages = listening_stages()
    add_dictation_tasks(stages, [dictation_test("T1", 3, 30)])
    (s,) = stages
    assert len(s["tasks"]) == 4
    assert dictation_task(s) == {
        "task_type": "dictation", "reference_id": "T1", "dimension_type": "part", "dimension_id": 3,
        "dimension_name": "Part 3", "n_questions": 12, "estimated_duration_minutes": 9,
    }
    assert s["facts"]["dictation_sentences"] == 12
    assert "Mở đầu bằng nghe chép 12 câu" in template_texts(s)["description"]


def test_utcid19_prefers_test_not_started():
    t1 = dictation_test("T1", 3, 30, done=5)
    t1["parts"].insert(0, {"partId": 2, "sentences": 24, "progress": {"done": 0}})  # Part khác: bỏ qua
    stages = listening_stages()
    add_dictation_tasks(stages, [t1, dictation_test("T2", 3, 30)])
    assert dictation_task(stages[0])["reference_id"] == "T2"


def test_utcid20_exactly_4_sentences_left_is_still_picked():
    stages = listening_stages()
    add_dictation_tasks(stages, [dictation_test("T1", 3, 20, done=16)])
    task = dictation_task(stages[0])
    # n_questions là MỐC tiến độ (16 đã làm + 4 còn lại = 20), không phải số câu của lượt này
    assert (task["n_questions"], task["estimated_duration_minutes"]) == (20, 5)
    assert stages[0]["facts"]["dictation_sentences"] == 4


def test_utcid21_only_3_sentences_left_is_skipped():
    stages = listening_stages()
    add_dictation_tasks(stages, [dictation_test("T1", 3, 20, done=17)])
    assert dictation_task(stages[0]) is None
    assert len(stages[0]["tasks"]) == 3
    assert "dictation_sentences" not in stages[0]["facts"]


def test_utcid22_both_started_prefers_lower_progress():
    stages = listening_stages()
    add_dictation_tasks(stages, [dictation_test("T1", 3, 30, done=10), dictation_test("T2", 3, 30, done=5),
                                 dictation_test("T3", 3, 30, done=20)])
    assert dictation_task(stages[0])["reference_id"] == "T2"


def test_utcid23_reading_part_has_no_dictation():
    stages = select_stages(profile([weak(dim_id=5)]), 60)
    add_dictation_tasks(stages, [dictation_test("T1", 5, 30), dictation_test("T2", 3, 30)])
    assert dictation_task(stages[0]) is None
    assert len(stages[0]["tasks"]) == 3


def test_utcid24_listening_format_uses_its_part():
    fmt = {**weak(), "dimension_type": "listening_format", "dimension_id": 7, "name": "Câu hỏi Wh-", "part_id": 2}
    stages = listening_stages(fmt)
    add_dictation_tasks(stages, [dictation_test("T1", 2, 24)])
    task = dictation_task(stages[0])
    assert (task["dimension_type"], task["dimension_id"], task["dimension_name"]) == ("part", 2, "Part 2")


def test_utcid25_empty_catalog_keeps_stage():
    # content-svc lỗi → _dictation_catalog trả [] → chặng nghe vẫn có các lượt trắc nghiệm
    stages = listening_stages()
    add_dictation_tasks(stages, [])
    assert dictation_task(stages[0]) is None
    assert len(stages[0]["tasks"]) == 3


# ─── Đặt tên chặng: LLM, lỗi thì template ───────────────────────────────────

GOAL = {"target_score": 750}


@pytest.fixture
def fake_llm(monkeypatch):
    """Thay llm_client.generate_json; `fake_llm.reply` là chuỗi trả về hoặc Exception để ném."""
    class Fake:
        reply: object = None
        calls = 0

        def __call__(self, system_prompt, user_prompt):
            self.calls += 1
            if isinstance(self.reply, Exception):
                raise self.reply
            return self.reply

    fake = Fake()
    monkeypatch.setattr(path_planner.llm_client, "generate_json", fake)
    monkeypatch.setattr(path_planner.llm_client, "_last_model", "gemini-test")
    return fake


def weak_and_keep_stages():
    return select_stages(profile([weak()], [strength(dim_id=2, mastery=85)]), 60)


def test_utcid26_llm_names_every_stage(fake_llm):
    stages = weak_and_keep_stages()
    fake_llm.reply = json.dumps({"stages": [
        {"title": "Chinh phục Part 5", "description": "Bạn đang đúng 38%, luyện dần lên 48%."},
        {"title": "Giữ chắc Part 2", "description": "Duy trì 85% bằng các câu Khó."},
    ]}, ensure_ascii=False)
    texts, model = name_stages(stages, GOAL)
    assert [t["title"] for t in texts] == ["Chinh phục Part 5", "Giữ chắc Part 2"]
    assert model == "gemini-test"


def test_utcid27_llm_error_falls_back_to_template(fake_llm):
    stages = weak_and_keep_stages()
    fake_llm.reply = RuntimeError("429 hết lượt")
    texts, model = name_stages(stages, GOAL)
    assert model == "template"
    assert texts == [
        {"title": "Củng cố Part 5",
         "description": "Đúng 38%. Mục tiêu 48% qua các lượt luyện, bắt đầu từ mức Vừa."},
        {"title": "Giữ phong độ Part 2",
         "description": "Bạn đang đúng 85% ở phần này. Luyện mức Khó để giữ vững và nâng thêm."},
    ]


def test_utcid28_llm_returns_wrong_number_of_stages(fake_llm):
    stages = weak_and_keep_stages()
    one = {"title": "Một chặng", "description": "Mô tả."}
    for named in ([one], [one, one, one]):  # thiếu chặng, thừa chặng
        fake_llm.reply = json.dumps({"stages": named}, ensure_ascii=False)
        texts, model = name_stages(stages, GOAL)
        assert model == "template"
        assert texts == [template_texts(s) for s in stages]


def test_utcid29_llm_returns_blank_title(fake_llm):
    stages = select_stages(profile([weak()]), 60)
    fake_llm.reply = json.dumps({"stages": [{"title": "  ", "description": "Có mô tả nhưng thiếu tên."}]})
    texts, model = name_stages(stages, GOAL)
    assert (texts, model) == ([template_texts(stages[0])], "template")


def test_utcid30_diagnostic_only_skips_llm(fake_llm):
    stages = [{"kind": "diagnostic", "facts": {}, "tasks": []}]
    texts, model = name_stages(stages, GOAL)
    assert fake_llm.calls == 0
    assert model == "template"
    assert texts[0]["title"] == "Làm bài chẩn đoán"


# ─── Giới hạn lập lại thủ công (60 giây) ────────────────────────────────────

@pytest.fixture
def clock(monkeypatch):
    now = {"t": 1000.0}
    monkeypatch.setattr(path_planner.time, "monotonic", lambda: now["t"])
    monkeypatch.setattr(path_planner, "_last_manual_replan", {})
    return now


def test_utcid31_first_manual_replan_allowed(clock):
    assert claim_manual_replan("u1") is True


def test_utcid32_second_replan_within_60s_refused(clock):
    assert claim_manual_replan("u1") is True
    clock["t"] += 59.9
    assert claim_manual_replan("u1") is False
    assert claim_manual_replan("u2") is True  # người khác không bị ảnh hưởng


def test_utcid33_replan_after_60s_allowed(clock):
    assert claim_manual_replan("u1") is True
    clock["t"] += 60
    assert claim_manual_replan("u1") is True
