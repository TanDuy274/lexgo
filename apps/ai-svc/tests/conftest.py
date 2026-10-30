"""Biến môi trường tối thiểu để import được app.core.config.settings khi chạy test (CI không có .env).
Test không kết nối DB / RabbitMQ / LLM: các giá trị chỉ để Settings() không báo thiếu trường.

CI chỉ cài pytest + httpx, pydantic-settings, openai (xem .github/workflows/ci.yml): các thư viện tạo audio / lưu
file mà question_generator kéo theo qua tts_service (edge_tts, minio, pydub) thay bằng module giả nếu chưa cài.
Test không gọi tới chúng; máy đã cài đủ requirements thì dùng bản thật."""
import importlib.util
import os
import sys
from unittest.mock import MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost:5432/test")
os.environ.setdefault("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
os.environ.setdefault("LLM_API_KEY", "test-key")

for _name in ("edge_tts", "minio", "pydub"):
    if importlib.util.find_spec(_name) is None:
        sys.modules[_name] = MagicMock(name=_name)
