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

import httpx
import os
from fastapi import APIRouter, Depends

CONTENT_SVC_URL = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")

@router.post("/explain-question", response_model=ExplainResponse)
def explain_question(payload: ExplainQuestionRequest):
    # 1. Nhúng câu hỏi + các phương án thành vector (điểm ngữ pháp thường nằm ở phương án)
    choices_text = " ".join(f"({c.get('label')}) {c.get('content')}" for c in payload.choices)
    vector = llm_client.embed(f"{payload.question_content}\n{choices_text}")
    search = {"vector": vector, "limit": 2, "topicCodes": payload.grammar_topic_codes,
              "kinds": ["grammar", "strategy", "vocabulary"]}
    if payload.part_code and payload.part_code[-1].isdigit():
        search["parts"] = [int(payload.part_code[-1])]

    # 2. Truy xuất tài liệu ngữ pháp (RAG) từ content-svc
    context_str = ""
    try:
        with httpx.Client() as client:
            res = client.post(
                f"{CONTENT_SVC_URL}/internal/knowledge-base/search",
                json=search,
                headers={"X-Internal-Secret": settings.internal_secret},
                timeout=5.0
            )
            if res.status_code == 200:
                rules = res.json()
                if rules:
                    context_str = "\n\nKiến thức tham khảo:\n"
                    for rule in rules:
                        context_str += f"- {rule['title']}: {rule['content']}\n"
    except Exception as e:
        print(f"Lỗi khi truy xuất RAG: {e}")

    # 3. Tạo Prompt
    user_prompt = (
        f"Câu hỏi: {payload.question_content}\n"
        f"Các lựa chọn: {payload.choices}"
        f"{context_str}"
    )
    prompt = (
        "Bạn là gia sư TOEIC. Hãy giải thích thật ngắn gọn, súc tích (tối đa 3-4 câu) tại sao đáp án đúng là đúng, và các đáp án khác là sai.\n"
        "Tuyệt đối KHÔNG dùng cú pháp LaTeX (dấu $) để viết công thức.\n"
        "Chỉ sử dụng và trích dẫn nguyên văn 'Kiến thức tham khảo' (nếu có liên quan trực tiếp đến ngữ pháp của câu). Dùng định dạng Markdown, đi thẳng vào vấn đề không lan man."
    )
    
    # 4. Sinh giải thích
    explanation = llm_client.generate(prompt, user_prompt)

    return ExplainResponse(ai_explanation=explanation, model_used=f"{llm_client.last_model}-rag")
