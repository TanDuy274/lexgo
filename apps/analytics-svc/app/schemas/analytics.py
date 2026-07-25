import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class UserSkillStatOut(BaseModel):
    id: uuid.UUID
    part_id: int
    grammar_topic_id: Optional[int] = None
    vocab_topic_id: Optional[int] = None
    total_attempts: int
    total_correct: int
    accuracy: Optional[float] = None
    last_updated: datetime

    model_config = ConfigDict(from_attributes=True)


class UserFormatStatOut(BaseModel):
    id: uuid.UUID
    format_id: int
    total_attempts: int
    total_correct: int
    accuracy: Optional[float] = None
    last_updated: datetime

    model_config = ConfigDict(from_attributes=True)


class ScorePredictionOut(BaseModel):
    id: uuid.UUID
    exam_id: Optional[int] = None
    predicted_scores: dict
    model_version: Optional[str] = None
    predicted_at: datetime

    model_config = ConfigDict(from_attributes=True)
