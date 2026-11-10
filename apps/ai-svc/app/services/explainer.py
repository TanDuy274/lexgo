"""
Giải thích đáp án có tra kho tri thức (RAG), dùng chung cho:
- `POST /explain-question` (trình soạn câu, trang làm bài);
- bộ sinh câu (`question_generator`): câu AI sinh có giải thích kèm nguồn như câu soạn tay.
"""
import json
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
    "nêu quy tắc; không liên quan thì bỏ qua, không bịa quy tắc. Viết như gia sư giảng trực tiếp: không nhắc tới "
    "cụm 'kiến thức tham khảo' hay việc mình được cung cấp tài liệu. Không dùng LaTeX. Không nhắc số thứ tự câu. "
    "Dùng Markdown đơn giản, đi thẳng vào vấn đề."
)

GROUP_EXPLAIN_PROMPT = EXPLAIN_PROMPT + (
    " Đây là một NHÓM câu dùng chung một đoạn văn / bài nghe: giải thích RIÊNG từng câu, đúng thứ tự, "
    'không ghi "Câu 1" ở đầu. Chỉ trả JSON: {"explanations": ["…", "…"], "used": [[1], []]}, số phần tử bằng '
    "số câu; used[k] là số thứ tự các mục 'Kiến thức tham khảo' mà giải thích câu k thực sự dựa vào ([] nếu không)."
)


def _search_rules(text: str, part_code: str | None, topic_codes: list[str] | None, limit: int = 2) -> list[dict]:
    """Tài liệu kho tri thức theo Part + chủ đề đã gắn, bù bằng độ giống nội dung. Lỗi thì trả rỗng."""
    try:
        search = {"vector": llm_client.embed(text), "limit": limit, "topicCodes": topic_codes or [],
                  "kinds": ["grammar", "strategy", "vocabulary"]}
        if part_code and part_code[-1].isdigit():
            search["parts"] = [int(part_code[-1])]
        res = httpx.post(f"{CONTENT_SVC_URL}/internal/knowledge-base/search", json=search,
                         headers={"X-Internal-Secret": settings.internal_secret}, timeout=10.0)
        if res.status_code == 200:
            return res.json()
    except Exception as e:
        logger.warning("Lỗi khi truy xuất RAG: %s", e)
    return []


CHOSEN_PROMPT = (
    " Học viên đã chọn phương án được đánh dấu 'học viên chọn' (sai): mở đầu bằng 1-2 câu chỉ ra vì sao "
    "lựa chọn đó sai và học viên có thể đã nhầm ở đâu, rồi mới giải thích đáp án đúng."
)


def _choices_text(choices: list[dict], chosen_label: str | None = None) -> str:
    return "\n".join(
        f"({c.get('label')}) {c.get('content')}"
        + ("  ← đáp án đúng" if c.get("isCorrect") else "")
        + ("  ← học viên chọn" if chosen_label and c.get("label") == chosen_label and not c.get("isCorrect") else "")
        for c in choices
    )


def explain_with_rag(
    question_content: str | None,
    choices: list[dict],
    part_code: str | None = None,
    grammar_topic_codes: list[str] | None = None,
    passage_content: str | None = None,
    group_order: int | None = None,
    use_rag: bool = True,
    chosen_label: str | None = None,
) -> tuple[str, list[dict], str]:
    """Trả (giải thích, nguồn [{id, title}], model). `choices`: [{label, content, isCorrect}].
    `chosen_label`: lựa chọn sai của học viên → giải thích theo lựa chọn đó (FR-18)."""
    chosen_label = chosen_label if any(
        c.get("label") == chosen_label and not c.get("isCorrect") for c in choices) else None
    choices_text = _choices_text(choices, chosen_label)

    # 1. RAG: tài liệu theo Part + chủ đề đã gắn cho câu, bù bằng độ giống nội dung (câu + phương án)
    rules = _search_rules(f"{question_content or ''}\n{choices_text}", part_code, grammar_topic_codes) if use_rag else []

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

    explanation = llm_client.generate(EXPLAIN_PROMPT + (CHOSEN_PROMPT if chosen_label else ""), user_prompt)
    sources = [{"id": r["id"], "title": r["title"]} for r in rules]
    return explanation.strip(), sources, f"{llm_client.last_model}{'-rag' if use_rag else ''}"


def explain_group_with_rag(
    passage: str,
    questions: list[dict],
    part_code: str | None = None,
    grammar_topic_codes: list[str] | None = None,
) -> tuple[list[str], list[list[dict]], str]:
    """Một lượt cho cả nhóm câu (giữ hạn mức). `questions`: [{content, choices}] theo thứ tự trong nhóm.
    Trả (giải thích từng câu, nguồn từng câu, model); raise ValueError khi model trả sai số câu."""
    blocks = []
    for k, q in enumerate(questions, 1):
        blank = f"{{{{{k}}}}}"
        head = f"Câu {k}" + (f" (chỗ trống {blank})" if blank in passage else "")
        blocks.append(f"{head}: {q.get('content') or 'Chọn phương án điền vào chỗ trống.'}\n{_choices_text(q['choices'])}")
    questions_text = "\n\n".join(blocks)
    rules = _search_rules(f"{passage[:1500]}\n{questions_text}", part_code, grammar_topic_codes, limit=3)
    user_prompt = f"Đoạn văn / transcript:\n{passage[:3500]}\n\n{questions_text}"
    if rules:
        user_prompt += "\n\nKiến thức tham khảo:\n" + "\n".join(
            f"[{i}] {r['title']}: {r['content']}" for i, r in enumerate(rules, 1))

    data = json.loads(llm_client.generate_json(GROUP_EXPLAIN_PROMPT, user_prompt))
    texts = data.get("explanations")
    if not isinstance(texts, list) or len(texts) != len(questions) or not all(
            isinstance(t, str) and t.strip() for t in texts):
        raise ValueError("Giải thích nhóm sai số câu")
    # Nguồn theo từng câu: chỉ ghi tài liệu model nói đã dựa vào, số không hợp lệ thì bỏ
    used = data.get("used") if isinstance(data.get("used"), list) else []
    sources = []
    for k in range(len(questions)):
        refs = used[k] if k < len(used) and isinstance(used[k], list) else []
        picked = {n for n in refs if isinstance(n, int) and 1 <= n <= len(rules)}
        sources.append([{"id": rules[n - 1]["id"], "title": rules[n - 1]["title"]} for n in sorted(picked)])
    return [t.strip() for t in texts], sources, f"{llm_client.last_model}-rag"


def with_sources(explanation: str, sources: list[dict]) -> str:
    """Cùng quy ước với content-svc (`questions.service.ts` explain): nguồn ghi cuối giải thích."""
    titles = [s["title"] for s in sources]
    return f"{explanation}\n\n**Nguồn tham chiếu:** {'; '.join(titles)}" if titles else explanation
