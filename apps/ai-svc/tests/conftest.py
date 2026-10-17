"""Biến môi trường tối thiểu để import được app.core.config.settings khi chạy test (CI không có .env).
Test không kết nối DB / RabbitMQ / LLM: các giá trị chỉ để Settings() không báo thiếu trường."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost:5432/test")
os.environ.setdefault("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
os.environ.setdefault("LLM_API_KEY", "test-key")
