import hmac
import os
import uuid
from fastapi import Depends, Header, HTTPException, status
import jwt
from jwt.exceptions import PyJWTError

from app.core.config import settings

# Lấy public key từ environment variable.
# Đảm bảo key có dạng PEM hoàn chỉnh (bắt đầu bằng -----BEGIN PUBLIC KEY-----)
JWT_PUBLIC_KEY = os.getenv("JWT_PUBLIC_KEY", "")

def get_current_user(authorization: str = Header(None)) -> dict:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Thiếu Authorization header",
        )
    
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Định dạng Authorization header phải là 'Bearer <token>'",
        )
    
    token = authorization[7:]
    
    if not JWT_PUBLIC_KEY:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Chưa cấu hình JWT_PUBLIC_KEY trên server",
        )

    try:
        # Giải mã và xác thực token bằng thuật toán RS256 và Public Key
        payload = jwt.decode(
            token,
            JWT_PUBLIC_KEY,
            algorithms=["RS256"]
        )
    except PyJWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token không hợp lệ hoặc đã hết hạn: {str(e)}",
        )
    # Token cấp trước RBAC theo quyền (chưa có claim `permissions`) → 401 để client tự refresh
    if not isinstance(payload.get("permissions"), list):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập cũ, cần làm mới token",
        )
    return payload  # {"sub", "username", "roles": [...], "permissions": [...]}


def has_permission(payload: dict, *codes: str) -> bool:
    """Token có ít nhất một trong các quyền (claim `permissions`, user-svc chép từ ma trận vai trò–quyền)."""
    granted = payload.get("permissions") or []
    return any(c in granted for c in codes)


def require_permission(*codes: str):
    """Dependency FastAPI: cần JWT có ít nhất một trong các quyền (token thiếu claim đã bị
    get_current_user trả 401)."""

    def dep(payload: dict = Depends(get_current_user)) -> dict:
        if not has_permission(payload, *codes):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không có quyền thực hiện thao tác này",
            )
        return payload

    return dep




def require_self_or_internal(
    user_id: uuid.UUID,
    authorization: str = Header(None),
    x_internal_secret: str = Header(None),
) -> None:
    """Route /users/{user_id}/*: service khác gọi bằng x-internal-secret, hoặc chính chủ / người có quyền
    learner.view gọi bằng JWT. Trước đây không kiểm gì nên học viên đã đăng nhập đọc được số liệu của bất kỳ ai."""
    if is_internal_call(x_internal_secret):
        return
    payload = get_current_user(authorization)
    if payload.get("sub") == str(user_id) or has_permission(payload, "learner.view"):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Không được xem số liệu của người dùng khác",
    )


def is_internal_call(secret: str | None) -> bool:
    """Request nội bộ giữa các service (header x-internal-secret). Không có secret mặc định:
    thiếu INTERNAL_SECRET thì mọi request nội bộ đều bị từ chối."""
    expected = settings.internal_secret
    return bool(expected) and bool(secret) and hmac.compare_digest(secret.encode(), expected.encode())


def require_internal(x_internal_secret: str | None = Header(default=None)) -> None:
    """Dependency FastAPI cho route chỉ service khác được gọi (gateway gỡ header này khỏi request
    của client). Thống nhất với NestJS: sai / thiếu secret → 401."""
    if not is_internal_call(x_internal_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sai hoặc thiếu x-internal-secret",
        )
