from urllib.parse import urlparse, parse_qs, urlunparse

from sqlalchemy import create_engine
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


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
