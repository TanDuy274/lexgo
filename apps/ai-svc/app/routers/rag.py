from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.auth import require_internal
from app.core.llm_client import llm_client

router = APIRouter()


class EmbedRequest(BaseModel):
    text: str


class EmbedResponse(BaseModel):
    vector: list[float]
    model: str


@router.post("/embed", response_model=EmbedResponse, dependencies=[Depends(require_internal)])
def embed_text(payload: EmbedRequest):
    """
    Tạo vector (1536 chiều, khớp cột vector của content-svc) cho kho tri thức RAG.
    Chỉ gọi nội bộ (content-svc tạo / sửa mục tri thức): hạn mức embedding có hạn, không mở cho học viên.
    """
    return EmbedResponse(vector=llm_client.embed(payload.text), model=llm_client.embed_model)
