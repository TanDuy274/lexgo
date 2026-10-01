import os
import uuid
from fastapi import Header, HTTPException, status
import jwt
from jwt.exceptions import PyJWTError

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
        return payload  # Trả về payload dạng dict: {"sub": "...", "username": "...", "roles": [...]}
    except PyJWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token không hợp lệ hoặc đã hết hạn: {str(e)}",
        )


INTERNAL_SECRET = os.getenv("INTERNAL_SECRET", "lexgo-internal-secret-2026")


def require_self_or_internal(
    user_id: uuid.UUID,
    authorization: str = Header(None),
    x_internal_secret: str = Header(None),
) -> None:
    """Route /users/{user_id}/*: service khác gọi bằng x-internal-secret, hoặc chính chủ / admin gọi bằng JWT.
    Trước đây không kiểm gì nên học viên đã đăng nhập đọc được số liệu của bất kỳ ai qua gateway."""
    if x_internal_secret and x_internal_secret == INTERNAL_SECRET:
        return
    payload = get_current_user(authorization)
    if payload.get("sub") == str(user_id) or "admin" in (payload.get("roles") or []):
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Không được xem số liệu của người dùng khác",
    )
