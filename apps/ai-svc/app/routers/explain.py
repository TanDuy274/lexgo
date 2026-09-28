from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.llm_client import llm_client
from app.models.ai import AiErrorAnalysis
from app.schemas.ai import ExplainRequest, ExplainResponse, ExplainQuestionRequest

router = APIRouter()

SYSTEM_PROMPT = (
    "Bạn là gia sư TOEIC. Giải thích ngắn gọn, dễ hiểu bằng tiếng Việt vì sao đáp án đúng là "
    "đáp án đã cho, và vì sao lựa chọn của học viên (nếu sai) không đúng."
)


@router.post("/explain", response_model=ExplainResponse)
def explain_answer(payload: ExplainRequest, db: Session = Depends(get_db)):
    # TODO: retrieve context liên quan qua content-svc (RAG) trước khi đưa vào prompt,
    # hiện tại demo chỉ dùng thẳng nội dung câu hỏi — chưa retrieval thật.
    user_prompt = (
        f"Câu hỏi: {payload.question_content}\n"
        f"Đáp án đúng: {payload.correct_answer}\n"
        f"Đáp án học viên chọn: {payload.user_answer}"
    )
    explanation = llm_client.generate(SYSTEM_PROMPT, user_prompt)

    record = AiErrorAnalysis(
        attempt_answer_id=payload.attempt_answer_id,
        user_id=payload.user_id,
        ai_explanation=explanation,
        model_used=llm_client.last_model,
    )
    db.add(record)
    db.commit()

    return ExplainResponse(ai_explanation=explanation, model_used=llm_client.last_model)

import logging
import os

import httpx

logger = logging.getLogger(__name__)
CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")

EXPLAIN_PROMPT = (
    "Bạn là gia sư TOEIC. Giải thích bằng tiếng Việt, ngắn gọn (3-5 câu), vì sao đáp án đúng là đúng và "
    "các phương án còn lại sai (bẫy gì). Nếu có 'Kiến thức tham khảo' liên quan trực tiếp thì dựa vào đó và "
    "nêu quy tắc; không liên quan thì bỏ qua, không bịa quy tắc. Không dùng LaTeX. Không nhắc số thứ tự câu. "
    "Dùng Markdown đơn giản, đi thẳng vào vấn đề."
)


@router.post("/explain-question", response_model=ExplainResponse)
def explain_question(payload: ExplainQuestionRequest):
    choices_text = "\n".join(
        f"({c.get('label')}) {c.get('content')}" + ("  ← đáp án đúng" if c.get("isCorrect") else "")
        for c in payload.choices
    )

    # 1. RAG: tài liệu theo Part + chủ đề đã gắn cho câu, bù bằng độ giống nội dung (câu + phương án)
    rules: list[dict] = []
    if payload.use_rag:
        try:
            vector = llm_client.embed(f"{payload.question_content}\n{choices_text}")
            search = {"vector": vector, "limit": 2, "topicCodes": payload.grammar_topic_codes,
                      "kinds": ["grammar", "strategy", "vocabulary"]}
            if payload.part_code and payload.part_code[-1].isdigit():
                search["parts"] = [int(payload.part_code[-1])]
            res = httpx.post(f"{CONTENT_SVC_URL}/internal/knowledge-base/search", json=search,
                             headers={"X-Internal-Secret": settings.internal_secret}, timeout=10.0)
            if res.status_code == 200:
                rules = res.json()
        except Exception as e:
            logger.warning("Lỗi khi truy xuất RAG: %s", e)

    # 2. Prompt
    context = ""
    question = payload.question_content or "(không in, xem phương án)"
    passage = payload.passage_content
    blank = f"{{{{{payload.group_order}}}}}" if payload.group_order else None
    if passage and blank and blank in passage:
        # Part 6: câu hỏi không có nội dung riêng, đoạn văn có nhiều chỗ trống → chỉ rõ chỗ trống của câu này,
        # nếu không model hay giải thích nhầm sang chỗ trống khác
        passage = passage.replace(blank, f"[{blank} ← CHỖ TRỐNG CỦA CÂU HỎI NÀY]")
        question = f"Chọn phương án điền vào chỗ trống {blank} trong đoạn văn." + (
            f" {payload.question_content}" if payload.question_content else "")
    if passage:
        context += f"Đoạn văn / transcript:\n{passage[:3000]}\n\n"
    user_prompt = f"{context}Câu hỏi: {question}\nPhương án:\n{choices_text}"
    if rules:
        user_prompt += "\n\nKiến thức tham khảo:\n" + "\n".join(f"- {r['title']}: {r['content']}" for r in rules)

    explanation = llm_client.generate(EXPLAIN_PROMPT, user_prompt)
    return ExplainResponse(
        ai_explanation=explanation.strip(),
        model_used=f"{llm_client.last_model}{'-rag' if payload.use_rag else ''}",
        sources=[{"id": r["id"], "title": r["title"]} for r in rules],
    )
