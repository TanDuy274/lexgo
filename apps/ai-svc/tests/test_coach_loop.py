"""Vòng gọi tool và quy tắc câu trả lời của AI Coach (app/services/coach_loop.py), với LLM giả.

Các test `test_utcidXX_…` là ca UTCID của F6 trong scripts/testing/specs/F6.json (sheet F6_AICoach của
docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.

Chạy: cd apps/ai-svc && pytest tests -v
"""
import json
from types import SimpleNamespace as NS

from app.services import coach_loop
from app.services.coach_loop import agent_loop, needs_rewrite, rewrite_messages, tidy, word_limit


def _tool_call(i: int, name: str, args: dict | None = None):
    return NS(id=f"call_{i}", function=NS(name=name, arguments=json.dumps(args or {})))


def _reply(content=None, tool_calls=None):
    msg = NS(content=content, tool_calls=tool_calls,
             model_dump=lambda exclude_none=True: {"role": "assistant", "content": content})
    return NS(model="fake", choices=[NS(message=msg)]), None


class FakeLLM:
    """Mỗi vòng còn được gửi tool thì xin gọi `per_round` tool; vòng không có tool thì trả lời."""

    def __init__(self, per_round: int):
        self.per_round = per_round
        self.rounds: list[dict] = []
        self.n = 0

    def __call__(self, round_no, messages, tool_args):
        self.rounds.append(tool_args)
        self.messages = messages
        if not tool_args:
            return _reply("Trả lời.")
        calls = []
        for _ in range(self.per_round):
            self.n += 1
            calls.append(_tool_call(self.n, "get_x", {"i": self.n}))
        return _reply(tool_calls=calls)


def test_stops_after_max_tool_calls():
    llm, ran = FakeLLM(per_round=1), []
    reply, model = agent_loop(llm, [], lambda name, args: ran.append(args) or {"ok": 1}, tool_defs=[{"x": 1}])
    assert reply == "Trả lời." and model == "fake"
    assert len(ran) == coach_loop.MAX_TOOL_CALLS
    # Vòng ngay sau lần gọi thứ 4 không còn tool → buộc trả lời
    assert llm.rounds[-1] == {} and len(llm.rounds) == coach_loop.MAX_TOOL_CALLS + 1


def test_parallel_calls_counted_and_extra_skipped():
    llm, ran = FakeLLM(per_round=3), []
    reply, _ = agent_loop(llm, [], lambda name, args: ran.append(args) or {}, tool_defs=[{}])
    assert reply == "Trả lời."
    # 3 + 3 lần xin gọi nhưng chỉ chạy 4; 2 lần còn lại được trả "skipped" (không chạy tool)
    assert len(ran) == 4


def test_first_round_requires_tool():
    llm = FakeLLM(per_round=1)
    agent_loop(llm, [], lambda n, a: {}, tool_defs=[{}])
    assert llm.rounds[0]["tool_choice"] == "required"
    assert llm.rounds[1]["tool_choice"] == "auto"


def test_word_limit():
    assert word_limit("Hôm nay tôi nên học gì?") == 150
    assert word_limit("Vì sao tôi hay sai câu có graphic?") == 220
    assert word_limit("Làm sao nghe Part 3 tốt hơn?") == 220
    assert word_limit("", brief=True) == 90


def test_needs_rewrite():
    assert not needs_rewrite("một " * 150, 150)
    assert not needs_rewrite("một " * 170, 150)  # dư 15% vẫn giữ
    assert needs_rewrite("một " * 200, 150)
    assert needs_rewrite("# Tiêu đề\nnội dung", 150)
    assert needs_rewrite("| a | b |\n|---|---|", 150)
    assert not needs_rewrite("- gạch đầu dòng\n- **đậm** 67%", 150)


def test_tidy():
    assert tidy("67 % lỗi\n\n\n\nhết") == "67% lỗi\n\nhết"


# ─── F6: các ca UTCID ────────────────────────────────────────────────────────

class StubbornLLM(FakeLLM):
    """Luôn xin gọi 1 tool, kể cả vòng cuối không được gửi tool (model không chịu trả lời)."""

    def __call__(self, round_no, messages, tool_args):
        self.rounds.append(tool_args)
        self.messages = messages
        self.n += 1
        return _reply(tool_calls=[_tool_call(self.n, "get_x")])


class ScriptedLLM(FakeLLM):
    """Trả lần lượt các phản hồi cho trước."""

    def __init__(self, *replies):
        super().__init__(per_round=0)
        self.replies = list(replies)

    def __call__(self, round_no, messages, tool_args):
        self.rounds.append(tool_args)
        self.messages = messages
        return self.replies.pop(0)


def _run(llm, **kw):
    ran = []
    reply, model = agent_loop(llm, [{"role": "user", "content": "Hôm nay học gì?"}],
                              lambda name, args: ran.append(args) or {"ok": 1}, tool_defs=[{"x": 1}], **kw)
    skipped = [m for m in llm.messages if m.get("role") == "tool" and json.loads(m["content"]) == coach_loop.SKIPPED]
    return reply, model, ran, skipped


def test_utcid01_one_tool_per_round_stops_at_4_calls():
    llm = FakeLLM(per_round=1)
    reply, model, ran, skipped = _run(llm)
    assert (reply, model) == ("Trả lời.", "fake")
    assert len(ran) == 4 and skipped == []
    assert len(llm.rounds) == 5 and llm.rounds[-1] == {}


def test_utcid02_parallel_calls_extra_ones_skipped():
    llm = FakeLLM(per_round=3)
    reply, _, ran, skipped = _run(llm)
    assert reply == "Trả lời."
    assert len(ran) == 4 and len(skipped) == 2
    assert len(llm.rounds) == 3


def test_utcid03_first_round_required_then_auto():
    llm = FakeLLM(per_round=1)
    _run(llm)
    assert [r.get("tool_choice") for r in llm.rounds] == ["required", "auto", "auto", "auto", None]


def test_utcid04_model_answers_without_tools():
    llm = ScriptedLLM(_reply("Bạn nên luyện Part 5."))
    reply, model, ran, _ = _run(llm)
    assert (reply, model) == ("Bạn nên luyện Part 5.", "fake")
    assert ran == [] and len(llm.rounds) == 1


def test_utcid05_blank_answer_returns_none():
    llm = ScriptedLLM(_reply("   \n "))
    reply, model, ran, _ = _run(llm)
    assert (reply, model) == (None, "fake")
    assert ran == []


def test_utcid06_invalid_tool_arguments_become_empty_dict():
    bad = NS(id="call_1", function=NS(name="get_x", arguments="{không phải json"))
    llm = ScriptedLLM(_reply(tool_calls=[bad]), _reply("Trả lời."))
    reply, _, ran, _ = _run(llm)
    assert reply == "Trả lời."
    assert ran == [{}]


def test_utcid07_model_never_stops_calling_tools():
    llm = StubbornLLM(per_round=1)
    reply, model, ran, skipped = _run(llm)
    assert (reply, model) == (None, "fake")
    assert len(llm.rounds) == coach_loop.MAX_ROUNDS
    assert len(ran) == 4 and len(skipped) == 1  # vòng cuối không chạy thêm tool, chỉ trả "skipped"


def test_utcid08_word_limit_normal_question():
    assert word_limit("Hôm nay tôi nên học gì?") == 150


def test_utcid09_word_limit_why_question():
    assert word_limit("Vì sao tôi hay sai câu có graphic?") == 220
    assert word_limit("Làm sao nghe Part 3 tốt hơn?") == 220


def test_utcid10_word_limit_brief():
    assert word_limit("Hôm nay tôi nên học gì?", brief=True) == 90


def test_utcid11_word_limit_brief_wins_over_why():
    assert word_limit("Vì sao tôi hay sai câu có graphic?", brief=True) == 90


def test_utcid12_172_words_within_15_percent():
    assert not needs_rewrite("một " * 172, 150)  # ngưỡng 150 × 1,15 = 172,5


def test_utcid13_173_words_over_15_percent():
    assert needs_rewrite("một " * 173, 150)


def test_utcid14_table_needs_rewrite():
    assert needs_rewrite("Kết quả:\n| Part | Đúng |\n|---|---|\n| 5 | 67% |", 150)


def test_utcid15_heading_needs_rewrite():
    assert needs_rewrite("# Lộ trình tuần này\nLuyện Part 5.", 150)


def test_utcid16_tidy_percent_and_blank_lines():
    assert tidy("Bạn đúng 67 % câu Part 5.\n\n\n\nHãy luyện thêm.  ") == "Bạn đúng 67% câu Part 5.\n\nHãy luyện thêm."


def test_utcid17_rewrite_prompt_keeps_reply_and_limit():
    reply = "| Part | Đúng |\n|---|---|\n| 5 | 67% |\nHãy luyện thêm 20 câu Part 5."
    system, user = rewrite_messages(reply, 150)
    assert system["role"] == "system" and user["role"] == "user"
    assert "tối đa 150 từ" in user["content"]
    assert "KHÔNG bảng" in user["content"] and "KHÔNG tiêu đề #" in user["content"]
    assert user["content"].endswith(reply)  # gửi nguyên văn câu trả lời cần viết gọn
