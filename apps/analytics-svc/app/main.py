from contextlib import asynccontextmanager
from fastapi import FastAPI
import logging

from app.core.database import Base, engine, add_missing_columns
import app.models  # noqa: F401 - đảm bảo mọi model đã đăng ký vào Base.metadata trước create_all
from app.routers import analytics, me, admin, admin_overview, internal
from app.consumers.attempt_consumer import start_consumer

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Start consumer in background
    logger.info("Starting attempt consumer...")
    conn = await start_consumer()
    yield
    # Cleanup
    logger.info("Closing consumer connection...")
    await conn.close()

app = FastAPI(title="Analytics Service", version="0.1.0", lifespan=lifespan)

# Dev only — tạo bảng trực tiếp từ model. Khi có Alembic, XÓA dòng này và dùng migration thay thế.
Base.metadata.create_all(bind=engine)
add_missing_columns()

app.include_router(analytics.router, prefix="/users", tags=["analytics"])
app.include_router(me.router, prefix="/me", tags=["me"])
app.include_router(admin.router, tags=["admin"])
app.include_router(admin_overview.router, tags=["admin"])
app.include_router(internal.router, tags=["internal"])


@app.get("/health")
def health():
    return {"status": "ok", "service": "analytics-svc"}
