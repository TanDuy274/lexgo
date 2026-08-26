import uuid

from sqlalchemy import Column, String, Integer, Numeric, TIMESTAMP, func
from sqlalchemy.dialects.postgresql import UUID, JSONB

from app.core.database import Base

# LƯU Ý RANH GIỚI SERVICE:
# grammar_topic_id / vocab_topic_id / format_id / part_id / exam_id ở dưới tham chiếu tới
# các bảng thuộc content_svc (schema khác, service khác sở hữu). KHÔNG khai báo ForeignKey
# xuyên schema ở đây — giữ đúng ranh giới microservices. Toàn vẹn dữ liệu được đảm bảo qua
# sự kiện (RabbitMQ) hoặc gọi API sang content-svc khi cần validate, không qua DB constraint.


class UserSkillStat(Base):
    __tablename__ = "user_skill_stats"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    part_id = Column(Integer, nullable=False)
    grammar_topic_id = Column(Integer, nullable=True)
    vocab_topic_id = Column(Integer, nullable=True)
    difficulty = Column(String(20), nullable=True)
    total_attempts = Column(Integer, default=0)
    total_correct = Column(Integer, default=0)
    total_time_spent = Column(Integer, default=0)
    accuracy = Column(Numeric(5, 2))
    last_updated = Column(TIMESTAMP(timezone=False), server_default=func.now(), onupdate=func.now())


class UserFormatStat(Base):
    __tablename__ = "user_format_stats"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    format_id = Column(Integer, nullable=False)
    total_attempts = Column(Integer, default=0)
    total_correct = Column(Integer, default=0)
    accuracy = Column(Numeric(5, 2))
    last_updated = Column(TIMESTAMP(timezone=False), server_default=func.now(), onupdate=func.now())


class ScorePrediction(Base):
    __tablename__ = "score_predictions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    exam_id = Column(Integer, nullable=True)
    predicted_scores = Column(JSONB)  # vd {"listening": 420, "reading": 390, "total": 810}
    model_version = Column(String(50))
    predicted_at = Column(TIMESTAMP(timezone=False), server_default=func.now())
