from fastapi import APIRouter
from pydantic import BaseModel
from app.core.llm_client import llm_client

router = APIRouter()

class EmbedRequest(BaseModel):
    text: str

class EmbedResponse(BaseModel):
    vector: list[float]

@router.post("/embed", response_model=EmbedResponse)
def embed_text(payload: EmbedRequest):
    """
    Tạo embedding vector cho một chuỗi văn bản đầu vào.
    Luôn trả về vector 768 chiều để khớp với Database Schema.
    """
    vector = llm_client.embed(payload.text)
    return EmbedResponse(vector=vector)
