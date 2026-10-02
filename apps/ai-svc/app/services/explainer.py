"""
Giải thích đáp án có tra kho tri thức (RAG), dùng chung cho:
- `POST /explain-question` (trình soạn câu, trang làm bài);
- bộ sinh câu (`question_generator`): câu AI sinh có giải thích kèm nguồn như câu soạn tay.
"""
import logging
import os

import httpx

from app.core.config import settings
from app.core.llm_client import llm_client

logger = logging.getLogger(__name__)
CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")

EXPLAIN_PROMPT = (
    "Bạn là gia sư TOEIC. Giải thích bằng tiếng Việt, ngắn gọn (3-5 câu), vì sao đáp án đúng là đúng và "
    "các phương án còn lại sai (bẫy gì). Nếu có 'Kiến thức tham khảo' liên quan trực tiếp thì dựa vào đó và "
    "nêu quy tắc; không liên quan thì bỏ qua, không bịa quy tắc. Không dùng LaTeX. Không nhắc số thứ tự câu. "
    "Dùng Markdown đơn giản, đi thẳng vào vấn đề."
)


def explain_with_rag(
    question_content: str | None,
    choices: list[dict],
    part_code: str | None = None,
    grammar_topic_codes: list[str] | None = None,
    passage_content: str | None = None,
    group_order: int | None = None,
    use_rag: bool = True,
) -> tuple[str, list[dict], str]:
    """Trả (giải thích, nguồn [{id, title}], model). `choices`: [{label, content, isCorrect}]."""
    choices_text = "\n".join(
        f"({c.get('label')}) {c.get('content')}" + ("  ← đáp án đúng" if c.get("isCorrect") else "")
        for c in choices
    )

    # 1. RAG: tài liệu theo Part + chủ đề đã gắn cho câu, bù bằng độ giống nội dung (câu + phương án)
    rules: list[dict] = []
    if use_rag:
        try:
            vector = llm_client.embed(f"{question_content or ''}\n{choices_text}")
            search = {"vector": vector, "limit": 2, "topicCodes": grammar_topic_codes or [],
                      "kinds": ["grammar", "strategy", "vocabulary"]}
            if part_code and part_code[-1].isdigit():
                search["parts"] = [int(part_code[-1])]
            res = httpx.post(f"{CONTENT_SVC_URL}/internal/knowledge-base/search", json=search,
                             headers={"X-Internal-Secret": settings.internal_secret}, timeout=10.0)
            if res.status_code == 200:
                rules = res.json()
        except Exception as e:
            logger.warning("Lỗi khi truy xuất RAG: %s", e)

    # 2. Prompt
    context = ""
    question = question_content or "(không in, xem phương án)"
    passage = passage_content
    blank = f"{{{{{group_order}}}}}" if group_order else None
    if passage and blank and blank in passage:
        # Part 6: câu hỏi không có nội dung riêng, đoạn văn có nhiều chỗ trống → chỉ rõ chỗ trống của câu này,
        # nếu không model hay giải thích nhầm sang chỗ trống khác
        passage = passage.replace(blank, f"[{blank} ← CHỖ TRỐNG CỦA CÂU HỎI NÀY]")
        question = f"Chọn phương án điền vào chỗ trống {blank} trong đoạn văn." + (
            f" {question_content}" if question_content else "")
    if passage:
        context += f"Đoạn văn / transcript:\n{passage[:3000]}\n\n"
    user_prompt = f"{context}Câu hỏi: {question}\nPhương án:\n{choices_text}"
    if rules:
        user_prompt += "\n\nKiến thức tham khảo:\n" + "\n".join(f"- {r['title']}: {r['content']}" for r in rules)

    explanation = llm_client.generate(EXPLAIN_PROMPT, user_prompt)
    sources = [{"id": r["id"], "title": r["title"]} for r in rules]
    return explanation.strip(), sources, f"{llm_client.last_model}{'-rag' if use_rag else ''}"


def with_sources(explanation: str, sources: list[dict]) -> str:
    """Cùng quy ước với content-svc (`questions.service.ts` explain): nguồn ghi cuối giải thích."""
    titles = [s["title"] for s in sources]
    return f"{explanation}\n\n**Nguồn tham chiếu:** {'; '.join(titles)}" if titles else explanation
