import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class ExplainRequest(BaseModel):
    attempt_answer_id: uuid.UUID
    user_id: uuid.UUID
    question_content: str
    user_answer: str
    correct_answer: str


class ExplainQuestionRequest(BaseModel):
    question_content: str
    choices: list[dict]
    # Để RAG lọc theo Part và lấy trước tài liệu cùng chủ đề ngữ pháp đã gắn cho câu
    part_code: Optional[str] = None
    grammar_topic_codes: list[str] = []
    # Đoạn văn / transcript của nhóm câu (Part 3/4/6/7), để AI hiểu câu hỏi
    passage_content: Optional[str] = None
    # Thứ tự câu trong nhóm; Part 6 = số chỗ trống {{n}} mà câu hỏi này ứng với
    group_order: Optional[int] = None
    # False = LLM không dùng kho tri thức (so sánh trong đánh giá E2)
    use_rag: bool = True
    # FR-18: nhãn học viên đã chọn (sai) → giải thích tập trung vào vì sao lựa chọn đó sai
    chosen_label: Optional[str] = None


class ExplainSource(BaseModel):
    id: str
    title: str


class ExplainResponse(BaseModel):
    ai_explanation: str
    error_type: Optional[str] = None
    model_used: str
    # Mục kho tri thức đã đưa vào prompt (RAG); rỗng khi không dùng / không có mục đủ sát
    sources: list[ExplainSource] = []


class RoadmapOut(BaseModel):
    id: uuid.UUID
    exam_id: Optional[str] = None
    goal_score: Optional[str] = None
    generated_plan: dict
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoadmapGenerateRequest(BaseModel):
    user_id: uuid.UUID
    exam_id: str
    goal_score: str


class RecommendationOut(BaseModel):
    id: uuid.UUID
    recommended_test_id: Optional[uuid.UUID] = None
    reason: Optional[str] = None
    was_accepted: Optional[bool] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
