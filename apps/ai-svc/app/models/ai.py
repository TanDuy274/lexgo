import uuid

from sqlalchemy import Column, Date, ForeignKey, String, Text, TIMESTAMP, Boolean, Integer, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID, JSONB, ARRAY

from app.core.database import Base

# LƯU Ý: cột embedding (VECTOR) thuộc bảng questions/vocabulary — do content-svc SỞ HỮU và ghi.
# ai-svc chỉ TÍNH embedding (gọi LLM) rồi gọi API content-svc để lưu, không tự ghi thẳng vào
# schema content_svc — giữ đúng ranh giới service dù cùng chung 1 Postgres instance.


class AiErrorAnalysis(Base):
    __tablename__ = "ai_error_analyses"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    attempt_answer_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    error_type = Column(String(100))
    ai_explanation = Column(Text)
    retrieved_context_ids = Column(ARRAY(UUID(as_uuid=True)))
    model_used = Column(String(50))
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())


class LearningRoadmap(Base):
    __tablename__ = "learning_roadmaps"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    exam_id = Column(String(20))
    goal_score = Column(String(20))
    generated_plan = Column(JSONB)
    status = Column(String(20), default="active")  # active, completed, replaced
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())


class RecommendationLog(Base):
    __tablename__ = "recommendation_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    recommended_test_id = Column(UUID(as_uuid=True))
    reason = Column(Text)
    was_accepted = Column(Boolean, nullable=True)
    # coach_created | path_task | next_action (thêm sau: xem ADDED_COLUMNS ở app/core/database.py)
    source = Column(String(20), nullable=True)
    dimension_type = Column(String(20), nullable=True)
    dimension_id = Column(Integer, nullable=True)
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
    # Học viên nộp bài mở từ gợi ý (practice-svc báo qua /coach/internal/recommendations/{id}/completed)
    completed_at = Column(TIMESTAMP(timezone=False), nullable=True)
    completed_attempt_id = Column(UUID(as_uuid=True), nullable=True)


class AiLabelFeedback(Base):
    """Người soạn giữ hay sửa nhãn AI gợi ý khi lưu câu — số liệu tỉ lệ chấp nhận cho báo cáo."""
    __tablename__ = "ai_label_feedback"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    question_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), nullable=True)
    part = Column(String(5))
    suggested = Column(JSONB)
    final = Column(JSONB)
    kept_difficulty = Column(Boolean)
    kept_topics = Column(Boolean)
    kept_formats = Column(Boolean)
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())


class AiGenerationJob(Base):
    __tablename__ = "ai_generation_jobs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    job_type = Column(String(50))  # generate_question, generate_explanation, generate_roadmap, grade_writing, grade_speaking
    input_payload = Column(JSONB)
    output_payload = Column(JSONB)
    status = Column(String(20), default="queued")  # queued, processing, done, failed
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
    finished_at = Column(TIMESTAMP(timezone=False), nullable=True)
    # Lô sinh câu (thêm sau, xem ADDED_COLUMNS ở app/core/database.py)
    requested_by = Column(UUID(as_uuid=True), nullable=True)
    pool = Column(String(10), nullable=True)          # exam | practice
    source_page = Column(String(20), nullable=True)   # practice_pool | exam_pool | test_builder | bank | overview
    test_id = Column(UUID(as_uuid=True), nullable=True)
    batch_id = Column(UUID(as_uuid=True), nullable=True)  # đợt nhiều lô (tạo đề bằng AI)


class CoachConversation(Base):
    """Một cuộc trò chuyện với AI Coach (lưu phía server: mở lại ở máy khác vẫn thấy)."""
    __tablename__ = "coach_conversations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    title = Column(String(120), nullable=False)
    # Cuộc mở từ "Hỏi Coach về bài này": các lượt sau vẫn hỏi về đúng bài đó
    attempt_id = Column(UUID(as_uuid=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
    deleted_at = Column(TIMESTAMP(timezone=False), nullable=True)


class CoachMessage(Base):
    __tablename__ = "coach_messages"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id = Column(UUID(as_uuid=True), ForeignKey("coach_conversations.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    role = Column(String(10), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    # Câu trả lời đầy đủ (tool_trace, actions, fallback, model_used) để vẽ lại thẻ hành động / các bước
    reply = Column(JSONB, nullable=True)
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())


class CoachBrief(Base):
    """Bản tin hôm nay của một người học (mọi thiết bị dùng chung; lần mở trước = bản tin ngày trước)."""
    __tablename__ = "coach_briefs"
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_coach_briefs_user_day"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    day = Column(Date, nullable=False)
    reply = Column(JSONB, nullable=False)
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
