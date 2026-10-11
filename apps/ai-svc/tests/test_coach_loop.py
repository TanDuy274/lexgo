"""Vòng gọi tool và quy tắc câu trả lời của AI Coach (app/services/coach_loop.py), với LLM giả.

Chạy: cd apps/ai-svc && pytest tests -v
"""
import json
from types import SimpleNamespace as NS

from app.services import coach_loop
from app.services.coach_loop import agent_loop, needs_rewrite, tidy, word_limit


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
