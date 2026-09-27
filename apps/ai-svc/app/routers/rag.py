from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

from app.core.config import settings
from app.core.llm_client import llm_client

router = APIRouter()


class EmbedRequest(BaseModel):
    text: str


class EmbedResponse(BaseModel):
    vector: list[float]
    model: str


@router.post("/embed", response_model=EmbedResponse)
def embed_text(payload: EmbedRequest, x_internal_secret: str = Header(None)):
    """
    Tạo vector (1536 chiều, khớp cột vector của content-svc) cho kho tri thức RAG.
    Chỉ gọi nội bộ (content-svc tạo / sửa mục tri thức): hạn mức embedding có hạn, không mở cho học viên.
    """
    if x_internal_secret != settings.internal_secret:
        raise HTTPException(status_code=401, detail="Chỉ gọi nội bộ")
    return EmbedResponse(vector=llm_client.embed(payload.text), model=llm_client.embed_model)
