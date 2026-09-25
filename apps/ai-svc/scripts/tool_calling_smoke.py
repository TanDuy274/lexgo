"""Kiểm tra nhanh provider LLM hiện tại (LLM_PROVIDER) có hỗ trợ tool-calling qua API OpenAI-compatible không.

Chạy trong container (có sẵn env + thư viện):
    docker compose exec ai-svc python scripts/tool_calling_smoke.py

Kết quả PASS nghĩa là AI Coach (/coach/chat) dùng được vòng lặp tool-calling với provider này.
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.config import settings  # noqa: E402
from app.core.llm_client import llm_client  # noqa: E402

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_skill_mastery",
            "description": "Lấy mức thành thạo (0-100) của học viên theo từng Part TOEIC.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    }
]

# Dữ liệu giả thay cho analytics-svc
FAKE_MASTERY = {"parts": [{"part": 5, "mastery_pct": 41.2}, {"part": 7, "mastery_pct": 63.0}]}


def main() -> int:
    print(f"Provider: {settings.llm_provider} | model: {llm_client.model}")
    messages = [
        {"role": "system", "content": "Bạn là trợ lý học TOEIC. Chỉ trả lời dựa trên dữ liệu lấy từ tool."},
        {"role": "user", "content": "Part nào tôi yếu nhất?"},
    ]

    t0 = time.time()
    first = llm_client.client.chat.completions.create(
        model=llm_client.model, messages=messages, tools=TOOLS, tool_choice="auto"
    )
    msg = first.choices[0].message
    if not msg.tool_calls:
        print(f"FAIL: model không gọi tool. Trả lời: {msg.content!r}")
        return 1

    call = msg.tool_calls[0]
    print(f"Bước 1 OK: model gọi tool '{call.function.name}' args={call.function.arguments}")

    # Gửi lại NGUYÊN message của model (không tự dựng lại): Gemini đính kèm thought_signature
    # trong extra_content của tool_call và bắt buộc phải có ở lượt sau, thiếu là lỗi 400.
    messages.append(msg.model_dump(exclude_none=True))
    messages.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(FAKE_MASTERY)})

    second = llm_client.client.chat.completions.create(model=llm_client.model, messages=messages, tools=TOOLS)
    answer = second.choices[0].message.content or ""
    print(f"Bước 2 OK: câu trả lời cuối ({time.time() - t0:.1f}s):\n{answer}")

    if "5" not in answer:
        print("WARN: câu trả lời không nhắc Part 5, cần xem lại prompt/kết quả tool.")
    print("PASS: provider hỗ trợ tool-calling.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
