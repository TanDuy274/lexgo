import time
import uuid
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.database import get_db
from app.services.path_planner import build_and_save_plan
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


import json
import logging

import httpx

from app.core.config import settings
from app.core.llm_client import llm_client

logger = logging.getLogger(__name__)

@router.post("/generate", response_model=RoadmapOut, deprecated=True)
def generate_roadmap(payload: RoadmapGenerateRequest, db: Session = Depends(get_db)):
    analytics_data = {}
    try:
        with httpx.Client() as client:
            res = client.get(
                f"{settings.analytics_svc_url}/users/{payload.user_id}/dashboard-analytics", timeout=5.0
            )
            if res.status_code == 200:
                analytics_data = res.json()
            else:
                logger.warning("analytics-svc trả %s cho user %s", res.status_code, payload.user_id)
    except Exception as e:
        logger.error("Lỗi gọi analytics-svc: %s", e)

    prompt = f"""
Bạn là chuyên gia luyện thi TOEIC. Dựa vào dữ liệu sau:
- Điểm mục tiêu: {payload.goal_score}
- Dữ liệu học viên hiện tại: {json.dumps(analytics_data, ensure_ascii=False)}

Hãy sinh ra lộ trình học (roadmap) dưới định dạng JSON CÓ CẤU TRÚC CHÍNH XÁC như sau:
{{
  "modules": [
    {{
      "title": "Tên lộ trình (vd: Bứt phá Part 5)",
      "description": "Mô tả ngắn gọn",
      "status": "in_progress",
      "tasks": [
        {{
           "id": "tạo_uuid_ngẫu_nhiên",
           "taskType": "lesson",
           "estimatedDurationMinutes": 30,
           "referenceId": "1"
        }},
        {{
           "id": "tạo_uuid_ngẫu_nhiên",
           "taskType": "vocab_practice",
           "estimatedDurationMinutes": 15,
           "referenceId": "default"
        }}
      ]
    }}
  ]
}}
Lưu ý quan trọng: taskType chỉ được phép là "lesson", "mini_test", "full_test" hoặc "vocab_practice". 
Chỉ trả về CHUỖI JSON HỢP LỆ, KHÔNG giải thích, KHÔNG bọc trong markdown (```json).
"""
    try:
        response_text = llm_client.generate(prompt, "")
        clean_json = response_text.strip()
        if clean_json.startswith("```json"):
            clean_json = clean_json[7:]
        if clean_json.endswith("```"):
            clean_json = clean_json[:-3]
        
        generated_plan = json.loads(clean_json.strip())
        if "modules" not in generated_plan:
            generated_plan = {"modules": []}
    except Exception as e:
        logger.error("Lỗi parse JSON lộ trình từ LLM: %s", e)
        generated_plan = {"modules": []}

    record = LearningRoadmap(
        user_id=payload.user_id,
        exam_id=payload.exam_id,
        goal_score=payload.goal_score,
        generated_plan=generated_plan,
        status="active",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


# ─── Lập lại lộ trình thích ứng (docs/api-contracts/adaptive-path.md C5, C6) ─────────────
# /generate + bảng learning_roadmaps ở trên là luồng cũ, không dùng nữa; lộ trình lưu ở practice-svc.

class ReplanGoal(BaseModel):
    target_score: int = Field(ge=10, le=990)
    target_date: str | None = None
    daily_minutes: int | None = None


class InternalReplanRequest(BaseModel):
    user_id: uuid.UUID
    goal_id: uuid.UUID
    reason: Literal["module_completed", "goal_changed", "manual"] = "module_completed"
    reason_detail: str | None = None
    goal: ReplanGoal


class ReplanRequest(ReplanGoal):
    goal_id: uuid.UUID


REPLAN_COOLDOWN_SECONDS = 60
_last_manual_replan: dict[str, float] = {}


@router.post("/internal/replan", status_code=202)
def replan_internal(payload: InternalReplanRequest, background: BackgroundTasks,
                    x_internal_secret: str = Header(None)):
    """C5: practice-svc gọi khi xong một chặng. Chạy nền để practice-svc không phải chờ LLM."""
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=401, detail="Sai hoặc thiếu x-internal-secret")
    background.add_task(build_and_save_plan, str(payload.user_id), str(payload.goal_id),
                        payload.goal.model_dump(), payload.reason, payload.reason_detail)
    return {"status": "accepted"}


@router.post("/replan", status_code=202)
def replan(payload: ReplanRequest, background: BackgroundTasks, user: dict = Depends(get_current_user)):
    """C6: nút "Cập nhật lộ trình" của học viên; tối đa 1 lần / 60 giây / người."""
    user_id = user["sub"]
    now = time.monotonic()
    if now - _last_manual_replan.get(user_id, -REPLAN_COOLDOWN_SECONDS) < REPLAN_COOLDOWN_SECONDS:
        raise HTTPException(status_code=429, detail="Lộ trình vừa được cập nhật, thử lại sau ít phút.")
    _last_manual_replan[user_id] = now
    goal = payload.model_dump(exclude={"goal_id"})
    background.add_task(build_and_save_plan, user_id, str(payload.goal_id), goal, "manual")
    return {"status": "accepted"}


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
