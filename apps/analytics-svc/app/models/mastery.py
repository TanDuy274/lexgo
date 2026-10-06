import uuid

from sqlalchemy import (
    Column,
    String,
    Integer,
    Boolean,
    Numeric,
    TIMESTAMP,
    Index,
    func,
)
from sqlalchemy.dialects.postgresql import UUID, ARRAY

from app.core.database import Base

# Xem ghi chú ranh giới service ở app/models/analytics.py — áp dụng y hệt ở đây:
# question_id / grammar_topic_ids tham chiếu content_svc, không khai báo FK xuyên schema.


class AnswerEvent(Base):
    """Bản sao từng câu trả lời (để replay/backtest qua /admin/recompute và E1)."""

    __tablename__ = "answer_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    attempt_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    question_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    part_id = Column(Integer, nullable=False, index=True)
    grammar_topic_ids = Column(ARRAY(Integer), nullable=False, server_default="{}")
    # Dạng câu (content_svc.question_formats), cho chiều listening_format (thêm sau: ADDED_COLUMNS)
    format_ids = Column(ARRAY(Integer), nullable=False, server_default="{}")
    difficulty = Column(String(20), nullable=True)  # easy | medium | hard
    is_correct = Column(Boolean, nullable=False)
    time_spent_seconds = Column(Integer, nullable=False, default=0)
    mode = Column(String(20), nullable=True)  # exam | practice | review
    submitted_at = Column(TIMESTAMP(timezone=False), nullable=False, index=True)
    created_at = Column(TIMESTAMP(timezone=False), server_default=func.now())

    __table_args__ = (
        Index("ix_answer_events_user_part", "user_id", "part_id"),
        Index("ix_answer_events_user_submitted", "user_id", "submitted_at"),
        Index(
            "ix_answer_events_grammar_topics_gin",
            "grammar_topic_ids",
            postgresql_using="gin",
        ),
    )


class SkillMastery(Base):
    """Năng lực hiện tại của user theo 1 chiều (part hoặc grammar_topic)."""

    __tablename__ = "skill_mastery"

    user_id = Column(UUID(as_uuid=True), primary_key=True)
    dimension_type = Column(String(20), primary_key=True)  # 'part' | 'grammar_topic'
    dimension_id = Column(Integer, primary_key=True)
    theta = Column(Numeric(6, 3), nullable=False, default=0)
    se = Column(Numeric(6, 3), nullable=True)  # null cho tới câu trả lời đầu tiên
    n_answers = Column(Integer, nullable=False, default=0)
    updated_at = Column(
        TIMESTAMP(timezone=False), server_default=func.now(), onupdate=func.now()
    )


class SkillMasteryHistory(Base):
    """Snapshot năng lực sau mỗi attempt — dùng vẽ biểu đồ tiến bộ theo thời gian."""

    __tablename__ = "skill_mastery_history"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    dimension_type = Column(String(20), nullable=False)
    dimension_id = Column(Integer, nullable=False)
    theta = Column(Numeric(6, 3), nullable=False)
    # SE tại thời điểm snapshot, để tính lại khoảng tin cậy dự đoán điểm theo thời gian (C9).
    # Thêm sau khi bảng đã có → bổ sung cột ở app/core/database.py::add_missing_columns.
    se = Column(Numeric(6, 3), nullable=True)
    mastery_pct = Column(Numeric(5, 2), nullable=False)
    n_answers = Column(Integer, nullable=False)
    attempt_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    snapshot_at = Column(TIMESTAMP(timezone=False), nullable=False)

    __table_args__ = (
        Index(
            "ix_smh_user_dim_time",
            "user_id",
            "dimension_type",
            "dimension_id",
            "snapshot_at",
        ),
    )


class QuestionCalibration(Base):
    """Độ khó (b) của từng câu hỏi, tự hiệu chỉnh theo dữ liệu trả lời của MỌI user."""

    __tablename__ = "question_calibration"

    question_id = Column(UUID(as_uuid=True), primary_key=True)
    b = Column(Numeric(6, 3), nullable=False)
    n_responses = Column(Integer, nullable=False, default=0)
    n_correct = Column(Integer, nullable=False, default=0)
    updated_at = Column(
        TIMESTAMP(timezone=False), server_default=func.now(), onupdate=func.now()
    )


class ProcessedAttempt(Base):
    """Gate idempotency cho consumer (F2) — 1 attemptId chỉ được xử lý đúng 1 lần.

    Có thêm cột user_id (ngoài attempt_id PK trong kế hoạch gốc) để
    GET /me/attempts/{id}/report xác định được attempt có thuộc đúng user hay không
    ngay cả khi attempt đó không có câu trả lời nào (answer_events rỗng)."""

    __tablename__ = "processed_attempts"

    attempt_id = Column(UUID(as_uuid=True), primary_key=True)
    user_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    processed_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
