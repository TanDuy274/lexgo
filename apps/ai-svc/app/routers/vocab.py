"""
AI từ vựng cho học viên:
- POST /vocab/lookup  điền sẵn thẻ từ (nghĩa theo câu đang đọc, phiên âm, từ liên quan) khi học viên bôi
  đen một từ chưa có trong kho; chỉ trả bản nháp, học viên tự bấm lưu (content-svc quick-save).
Mọi tài khoản đăng nhập đều gọi được (JWT qua gateway).
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.services.word_lookup import LookupRateLimited, lookup_word

router = APIRouter()


class LookupRequest(BaseModel):
    word: str = Field(min_length=1, max_length=50)
    # Câu chứa từ trong bài: để chọn đúng nghĩa
    sentence: str | None = Field(default=None, max_length=400)


@router.post("/lookup")
async def lookup(payload: LookupRequest, user: dict = Depends(get_current_user)):
    if len(payload.word.split()) > 4:
        raise HTTPException(status_code=400, detail="Chỉ tra được từ hoặc cụm tối đa 4 từ")
    try:
        return await lookup_word(payload.word, payload.sentence, str(user["sub"]))
    except LookupRateLimited:
        raise HTTPException(status_code=429, detail="Bạn tra từ hơi nhanh, đợi một lát rồi thử lại nhé")
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
