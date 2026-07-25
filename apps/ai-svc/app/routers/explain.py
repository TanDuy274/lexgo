from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.llm_client import llm_client
from app.models.ai import AiErrorAnalysis
from app.schemas.ai import ExplainRequest, ExplainResponse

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
        model_used="gpt-4o-mini",
    )
    db.add(record)
    db.commit()

    return ExplainResponse(ai_explanation=explanation, model_used="gpt-4o-mini")
