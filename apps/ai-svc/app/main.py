from fastapi import FastAPI
from contextlib import asynccontextmanager
import asyncio
import logging

# Log INFO của code app (lập lộ trình, Coach…); thư viện ngoài giữ mức WARNING
logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
logging.getLogger("app").setLevel(logging.INFO)

from app.core.database import Base, add_missing_columns, engine
from app.routers import explain, roadmap, generate, rag, assist, coach, vocab
from app.consumers import goal_consumer

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Khởi chạy RabbitMQ Consumer ở background
    conn = await goal_consumer.start_consumer()
    yield
    # Hủy task khi app tắt
    await conn.close()

from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
import logging

app = FastAPI(title="AI Agent Service", version="0.1.0", lifespan=lifespan)

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    body = await request.body()
    logging.error(f"Validation Error: {exc.errors()}\nBody: {body.decode()}")
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors()},
    )

# Dev only — tạo bảng trực tiếp từ model. Khi có Alembic, XÓA dòng này và dùng migration thay thế.
Base.metadata.create_all(bind=engine)
add_missing_columns()

app.include_router(explain.router, tags=["ai-explain"])
app.include_router(roadmap.router, prefix="/roadmaps", tags=["ai-roadmap"])
app.include_router(roadmap.recommendation_router, prefix="/recommendations", tags=["ai-recommendation"])
app.include_router(generate.router, prefix="/generate", tags=["ai-generate"])
app.include_router(rag.router, prefix="/rag", tags=["ai-rag"])
app.include_router(assist.router, prefix="/assist", tags=["ai-assist"])
app.include_router(coach.router, prefix="/coach", tags=["ai-coach"])
app.include_router(vocab.router, prefix="/vocab", tags=["ai-vocab"])



@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-svc"}
