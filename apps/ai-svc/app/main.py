from fastapi import FastAPI

from app.core.database import Base, engine
from app.routers import explain, roadmap

app = FastAPI(title="AI Agent Service", version="0.1.0")

# Dev only — tạo bảng trực tiếp từ model. Khi có Alembic, XÓA dòng này và dùng migration thay thế.
Base.metadata.create_all(bind=engine)

app.include_router(explain.router, tags=["ai-explain"])
app.include_router(roadmap.router, prefix="/roadmaps", tags=["ai-roadmap"])
app.include_router(roadmap.recommendation_router, prefix="/recommendations", tags=["ai-recommendation"])


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-svc"}
