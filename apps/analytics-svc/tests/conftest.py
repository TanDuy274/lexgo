"""Biến môi trường tối thiểu để import được app.core.config.settings khi chạy test (CI không có .env).
Test không kết nối DB / RabbitMQ: create_engine chỉ dựng engine, chưa mở kết nối."""
import os

os.environ.setdefault("DATABASE_URL", "postgresql://test:test@localhost:5432/test?schema=analytics_svc")
os.environ.setdefault("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
