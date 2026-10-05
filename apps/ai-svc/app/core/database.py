from urllib.parse import urlparse, parse_qs, urlunparse

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base

from app.core.config import settings


def _split_schema(url: str) -> tuple[str, str | None]:
    """Tách ?schema=ai_svc ra khỏi DATABASE_URL — xem giải thích chi tiết ở analytics-svc/app/core/database.py."""
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    schema = query.pop("schema", [None])[0]
    clean_query = "&".join(f"{k}={v[0]}" for k, v in query.items())
    clean_url = urlunparse(parsed._replace(query=clean_query))
    return clean_url, schema


_CLEAN_DATABASE_URL, DB_SCHEMA = _split_schema(settings.database_url)

engine = create_engine(
    _CLEAN_DATABASE_URL,
    execution_options={"schema_translate_map": {None: DB_SCHEMA}} if DB_SCHEMA else {},
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# Cột thêm sau khi bảng đã có: create_all không ALTER bảng cũ → bổ sung khi khởi động (mẫu của analytics-svc)
ADDED_COLUMNS = [
    # FR-20: gợi ý đến từ đâu (bài Coach tạo / nhiệm vụ lộ trình / gợi ý học tiếp) và cho chiều năng lực nào
    ("recommendation_logs", "source", "VARCHAR(20)"),
    ("recommendation_logs", "dimension_type", "VARCHAR(20)"),
    ("recommendation_logs", "dimension_id", "INTEGER"),
    # FR-20 tầng 2: gợi ý được làm xong (nộp bài mở từ link có rec=<id>)
    ("recommendation_logs", "completed_at", "TIMESTAMP"),
    ("recommendation_logs", "completed_attempt_id", "UUID"),
    # Lô sinh (docs/api-contracts/ai-generation.md): ai yêu cầu, vào kho nào, bấm từ đâu, cho đề nào, thuộc đợt nào
    ("ai_generation_jobs", "requested_by", "UUID"),
    ("ai_generation_jobs", "pool", "VARCHAR(10)"),
    ("ai_generation_jobs", "source_page", "VARCHAR(20)"),
    ("ai_generation_jobs", "test_id", "UUID"),
    ("ai_generation_jobs", "batch_id", "UUID"),
]


def add_missing_columns():
    schema = DB_SCHEMA or "public"
    with engine.begin() as conn:
        for table, column, ddl_type in ADDED_COLUMNS:
            conn.execute(text(f'ALTER TABLE "{schema}"."{table}" ADD COLUMN IF NOT EXISTS "{column}" {ddl_type}'))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
