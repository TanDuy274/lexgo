from urllib.parse import urlparse, parse_qs, urlunparse

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base

from app.core.config import settings


def _split_schema(url: str) -> tuple[str, str | None]:
    """
    DATABASE_URL trong docker-compose có dạng ...?schema=analytics_svc — SQLAlchemy/psycopg2
    KHÔNG tự hiểu tham số này (libpq chỉ âm thầm bỏ qua, không set search_path).
    Hàm này tách "schema" ra khỏi query string, trả về (url sạch để connect, tên schema thật).
    """
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    schema = query.pop("schema", [None])[0]
    clean_query = "&".join(f"{k}={v[0]}" for k, v in query.items())
    clean_url = urlunparse(parsed._replace(query=clean_query))
    return clean_url, schema


_CLEAN_DATABASE_URL, DB_SCHEMA = _split_schema(settings.database_url)

# schema_translate_map: mọi Table không khai báo schema tường minh sẽ tự động
# được map vào DB_SCHEMA khi thực thi câu lệnh — không cần sửa từng model.
engine = create_engine(
    _CLEAN_DATABASE_URL,
    execution_options={"schema_translate_map": {None: DB_SCHEMA}} if DB_SCHEMA else {},
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# create_all chỉ tạo bảng chưa có, không ALTER bảng đã tồn tại (service này chưa có migration):
# cột thêm vào model sau khi bảng đã có thì khai báo ở đây, lệnh idempotent chạy lúc khởi động.
ADDED_COLUMNS = [
    ("skill_mastery_history", "se", "NUMERIC(6, 3)"),
    # Chiều listening_format: dạng câu của từng câu trả lời (backfill: python -m app.scripts.backfill_format_ids)
    ("answer_events", "format_ids", "INTEGER[] NOT NULL DEFAULT '{}'"),
]


def add_missing_columns():
    schema = DB_SCHEMA or "public"
    with engine.begin() as conn:
        for table, column, ddl_type in ADDED_COLUMNS:
            conn.execute(text(
                f'ALTER TABLE "{schema}"."{table}" ADD COLUMN IF NOT EXISTS "{column}" {ddl_type}'
            ))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
