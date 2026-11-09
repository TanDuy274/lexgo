import uuid
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.core.config import settings
from app.services.path_planner import build_and_save_plan, claim_manual_replan

router = APIRouter()


# ─── Lập lại lộ trình thích ứng (docs/api-contracts/adaptive-path.md C5, C6) ─────────────
# Lộ trình lưu ở practice-svc (learning_paths); ai-svc chỉ lập kế hoạch rồi gửi sang (C3).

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



@router.post("/internal/replan", status_code=202)
def replan_internal(payload: InternalReplanRequest, background: BackgroundTasks,
                    x_internal_secret: str = Header(None)):
    """C5: practice-svc gọi khi xong lộ trình chẩn đoán (người mới), để dựng lộ trình thật từ kết quả
    bài chẩn đoán. Chạy nền để practice-svc không phải chờ LLM."""
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=401, detail="Sai hoặc thiếu x-internal-secret")
    background.add_task(build_and_save_plan, str(payload.user_id), str(payload.goal_id),
                        payload.goal.model_dump(), payload.reason, payload.reason_detail)
    return {"status": "accepted"}


@router.post("/replan", status_code=202)
def replan(payload: ReplanRequest, background: BackgroundTasks, user: dict = Depends(get_current_user)):
    """C6: nút "Cập nhật lộ trình" của học viên; tối đa 1 lần / 60 giây / người."""
    user_id = user["sub"]
    if not claim_manual_replan(user_id):
        raise HTTPException(status_code=429, detail="Lộ trình vừa được cập nhật, thử lại sau ít phút.")
    goal = payload.model_dump(exclude={"goal_id"})
    background.add_task(build_and_save_plan, user_id, str(payload.goal_id), goal, "manual")
    return {"status": "accepted"}
