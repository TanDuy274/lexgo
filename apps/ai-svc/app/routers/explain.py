import json
import re

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.llm_client import llm_client
from app.models.ai import AiErrorAnalysis
from app.schemas.ai import ExplainRequest, ExplainResponse, ExplainQuestionRequest
from app.services.explainer import explain_with_rag

router = APIRouter()


def require_internal(x_internal_secret: str | None = Header(default=None)) -> None:
    """Các route ở đây gọi LLM với nội dung do bên gọi gửi: chỉ dịch vụ nội bộ (content-svc) được gọi,
    nếu không học viên nào cũng dùng hạn mức LLM với prompt tùy ý được (gateway proxy nguyên /ai-svc/*)."""
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=403, detail="Chỉ dịch vụ nội bộ được gọi")

SYSTEM_PROMPT = (
    "Bạn là gia sư TOEIC. Giải thích ngắn gọn, dễ hiểu bằng tiếng Việt vì sao đáp án đúng là "
    "đáp án đã cho, và vì sao lựa chọn của học viên (nếu sai) không đúng."
)


@router.post("/explain", response_model=ExplainResponse, dependencies=[Depends(require_internal)])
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


@router.post("/explain-question", response_model=ExplainResponse, dependencies=[Depends(require_internal)])
def explain_question(payload: ExplainQuestionRequest):
    explanation, sources, model = explain_with_rag(
        payload.question_content, payload.choices, payload.part_code, payload.grammar_topic_codes,
        payload.passage_content, payload.group_order, payload.use_rag, payload.chosen_label,
    )
    return ExplainResponse(ai_explanation=explanation, model_used=model, sources=sources)


TRANSLATE_CHOICES_PROMPT = (
    "Bạn là biên dịch viên TOEIC. Dịch từng phương án trả lời (tiếng Anh) sang tiếng Việt tự nhiên, ngắn gọn, "
    "sát nghĩa; phương án chỉ là một từ / cụm thì dịch từ / cụm đó. Có câu hỏi / đoạn văn kèm theo thì dùng để "
    "chọn đúng nghĩa, không dịch câu hỏi. Chỉ trả JSON dạng {\"A\": \"…\", \"B\": \"…\"}, đủ mọi nhãn được đưa."
)


class TranslateChoicesRequest(BaseModel):
    # Câu hỏi / đoạn văn chỉ để hiểu ngữ cảnh
    question_content: str | None = None
    passage_content: str | None = None
    choices: list[dict]  # [{label, content}]


@router.post("/translate-choices", dependencies=[Depends(require_internal)])
def translate_choices(payload: TranslateChoicesRequest):
    """Dịch các phương án chưa có bản dịch; content-svc lưu kết quả vào DB nên mỗi phương án chỉ dịch một lần."""
    wanted = {str(c.get("label")): str(c.get("content") or "").strip() for c in payload.choices if c.get("label")}
    wanted = {k: v for k, v in wanted.items() if v}
    if not wanted:
        return {"translations": {}}

    context = "\n".join(
        x for x in (
            f"Câu hỏi: {payload.question_content[:600]}" if payload.question_content else "",
            f"Đoạn văn: {payload.passage_content[:1500]}" if payload.passage_content else "",
        ) if x
    )
    user_prompt = (context + "\n\n" if context else "") + "Các phương án cần dịch:\n" + json.dumps(wanted, ensure_ascii=False)
    try:
        raw = llm_client.generate_json(TRANSLATE_CHOICES_PROMPT, user_prompt)
        data = json.loads(re.sub(r"^```(?:json)?|```$", "", raw.strip()).strip())
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI chưa dịch được: {e}")
    return {"translations": {k: str(v).strip() for k, v in data.items() if k in wanted and str(v).strip()}}
