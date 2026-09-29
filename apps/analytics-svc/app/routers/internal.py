"""
/internal/* — endpoint cho service khác gọi trực tiếp (không qua gateway), xác thực bằng
header x-internal-secret. Hợp đồng: docs/api-contracts/adaptive-path.md.
"""
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Header, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.routers import me
from app.routers.admin import _check_internal_secret

router = APIRouter()


@router.get("/internal/users/{user_id}/learning-profile")
def get_learning_profile(
    user_id: uuid.UUID,
    target: Optional[int] = Query(None, ge=10, le=990),
    x_internal_secret: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """C1: gom mọi số liệu ai-svc cần để lập lộ trình trong 1 lần gọi. Mỗi khối con gọi
    đúng hàm của /me/* tương ứng với user_id tường minh, nên luôn giống hệt response /me/*."""
    _check_internal_secret(x_internal_secret)
    return {
        "user_id": str(user_id),
        "mastery": me.get_mastery(user_id=user_id, db=db),
        "prediction": me.get_prediction(target=target, user_id=user_id, db=db),
        "next_actions": me.get_next_actions(user_id=user_id, db=db),
        "strengths": me.get_strengths(user_id=user_id, db=db),
        "generated_at": me._iso_z(datetime.utcnow()),
    }
