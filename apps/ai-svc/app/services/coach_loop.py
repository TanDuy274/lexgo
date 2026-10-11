"""Phần thuần logic của AI Coach (chỉ dùng thư viện chuẩn, test được không cần LLM / dịch vụ):
vòng gọi tool có giới hạn số lần gọi, giới hạn số từ của câu trả lời và chuẩn hoá nhỏ bằng code.

`call(round_no, messages, tool_args)` trả (response kiểu OpenAI, _); `run_tool(name, args)` chạy một tool.
"""
import json
import re
from typing import Callable

MAX_ROUNDS = 5
# Tối đa bấy nhiêu lần gọi tool trong một lượt (đếm từng lần gọi, kể cả gọi song song trong một vòng)
MAX_TOOL_CALLS = 4

SKIPPED = {"skipped": "Đã đủ số bước, hãy trả lời bằng dữ liệu đã có."}


def agent_loop(call: Callable, base_messages: list[dict], run_tool: Callable[[str, dict], object],
               tool_defs: list[dict], max_rounds: int = MAX_ROUNDS,
               max_calls: int = MAX_TOOL_CALLS) -> tuple[str | None, str | None]:
    """Vòng 1 bắt buộc gọi tool, vòng cuối (hoặc khi đã đủ số lần gọi) bắt buộc trả lời. Trả (câu trả lời, model)."""
    messages = list(base_messages)
    model = None
    calls = 0
    for round_no in range(max_rounds):
        last = round_no == max_rounds - 1 or calls >= max_calls
        # Vòng cuối không gửi tool để model buộc phải viết câu trả lời (tool_choice="none" có khi vẫn trả rỗng)
        tool_args = {} if last else {"tools": tool_defs, "tool_choice": "required" if round_no == 0 else "auto"}
        res, _ = call(round_no, messages, tool_args)
        model = getattr(res, "model", None) or model
        msg = res.choices[0].message
        if not msg.tool_calls:
            return (msg.content or "").strip() or None, model
        # Gửi lại nguyên message (kể cả trường ẩn extra_content.google.thought_signature): model Gemini
        # "thinking" từ chối vòng sau nếu thiếu chữ ký của lần gọi tool
        messages.append(msg.model_dump(exclude_none=True))
        for tc in msg.tool_calls:
            try:
                args = json.loads(tc.function.arguments or "{}")
            except ValueError:
                args = {}
            if calls >= max_calls:
                # Vẫn phải trả lời mọi tool_call của message (API đòi đủ), nhưng không chạy thêm
                result = SKIPPED
            else:
                calls += 1
                result = run_tool(tc.function.name, args)
            messages.append({"role": "tool", "tool_call_id": tc.id, "name": tc.function.name,
                             "content": json.dumps(result, ensure_ascii=False)})
    return None, model


# Câu "vì sao / làm sao" được dài hơn (khớp quy tắc trong system prompt)
WHY_RE = re.compile(r"(vì sao|tại sao|làm sao|làm thế nào|như thế nào|cách nào)", re.I)
TABLE_OR_HEADING_RE = re.compile(r"^\s*(#|\|.*\|)", re.M)


def count_words(text: str) -> int:
    return len(re.findall(r"\w+", text))


def word_limit(question: str, brief: bool = False) -> int:
    return 90 if brief else 220 if WHY_RE.search(question) else 150


def needs_rewrite(reply: str, limit: int) -> bool:
    """Quá giới hạn (cho dư 15%) hoặc có bảng / tiêu đề."""
    return count_words(reply) > limit * 1.15 or bool(TABLE_OR_HEADING_RE.search(reply))


def tidy(reply: str) -> str:
    """"67 %" → "67%", bỏ dòng trống thừa."""
    reply = re.sub(r"(\d)\s+%", r"\1%", reply)
    return re.sub(r"\n{3,}", "\n\n", reply).strip()


def rewrite_messages(reply: str, limit: int) -> list[dict]:
    """Lượt gọi (không tool) nhờ cùng provider viết gọn lại câu trả lời quá dài / có bảng."""
    return [
        {"role": "system",
         "content": "Bạn biên tập câu trả lời của AI Coach luyện thi TOEIC. Chỉ trả về câu trả lời đã viết lại."},
        {"role": "user", "content": (
            f"Viết gọn câu trả lời dưới đây trong tối đa {limit} từ, tiếng Việt, Markdown đơn giản (đoạn ngắn, gạch "
            "đầu dòng; KHÔNG bảng, KHÔNG tiêu đề #). Giữ nguyên mọi con số, ví dụ và việc nên làm cuối cùng; không "
            "thêm thông tin mới.\n\n" + reply)},
    ]
