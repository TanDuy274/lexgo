from fastapi import FastAPI

from app.core.database import Base, engine
from app.routers import analytics

app = FastAPI(title="Analytics Service", version="0.1.0")

# Dev only — tạo bảng trực tiếp từ model. Khi có Alembic, XÓA dòng này và dùng migration thay thế.
Base.metadata.create_all(bind=engine)

app.include_router(analytics.router, prefix="/users", tags=["analytics"])


@app.get("/health")
def health():
    return {"status": "ok", "service": "analytics-svc"}
