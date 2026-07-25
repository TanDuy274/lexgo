import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.analytics import UserSkillStat, UserFormatStat, ScorePrediction
from app.schemas.analytics import UserSkillStatOut, UserFormatStatOut, ScorePredictionOut

router = APIRouter()


@router.get("/{user_id}/skill-stats", response_model=list[UserSkillStatOut])
def get_skill_stats(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return db.query(UserSkillStat).filter(UserSkillStat.user_id == user_id).all()


@router.get("/{user_id}/format-stats", response_model=list[UserFormatStatOut])
def get_format_stats(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return db.query(UserFormatStat).filter(UserFormatStat.user_id == user_id).all()


@router.get("/{user_id}/score-predictions", response_model=list[ScorePredictionOut])
def get_score_predictions(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return (
        db.query(ScorePrediction)
        .filter(ScorePrediction.user_id == user_id)
        .order_by(ScorePrediction.predicted_at.desc())
        .all()
    )
