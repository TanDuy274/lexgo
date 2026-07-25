import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.ai import LearningRoadmap, RecommendationLog
from app.schemas.ai import RoadmapOut, RoadmapGenerateRequest, RecommendationOut

router = APIRouter()


@router.get("/{user_id}", response_model=list[RoadmapOut])
def get_roadmaps(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.user_id == user_id, LearningRoadmap.status == "active")
        .all()
    )


@router.post("/generate", response_model=RoadmapOut)
def generate_roadmap(payload: RoadmapGenerateRequest, db: Session = Depends(get_db)):
    # TODO: gọi LLM sinh lộ trình dựa trên user_skill_stats (lấy qua API analytics-svc),
    # hiện tại demo trả về 1 plan rỗng để có luồng end-to-end chạy được trước.
    record = LearningRoadmap(
        user_id=payload.user_id,
        exam_id=payload.exam_id,
        goal_score=payload.goal_score,
        generated_plan={"milestones": []},
        status="active",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


recommendation_router = APIRouter()


@recommendation_router.get("/{user_id}", response_model=list[RecommendationOut])
def get_recommendations(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return (
        db.query(RecommendationLog)
        .filter(RecommendationLog.user_id == user_id)
        .order_by(RecommendationLog.created_at.desc())
        .limit(10)
        .all()
    )
