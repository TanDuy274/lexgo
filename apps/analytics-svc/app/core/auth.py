import os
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
