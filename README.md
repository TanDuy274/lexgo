# TOEIC AI Platform

Nền tảng luyện thi TOEIC ứng dụng AI Agent & Learning Analytics — đồ án tốt nghiệp.

## Cấu trúc project

```
apps/
  web-client/        # Frontend học viên - Next.js + TypeScript + TailwindCSS
  web-admin/          # Frontend quản trị - Next.js + TypeScript + TailwindCSS
  api-gateway/       # API Gateway - NestJS
  user-svc/          # User & Auth - NestJS
  content-svc/       # Content/Question Bank - NestJS
  practice-svc/      # Practice/Attempt - NestJS
  analytics-svc/      # Learning Analytics - Python FastAPI
  ai-svc/            # AI Agent / RAG - Python FastAPI
infra/
  postgres/init.sql   # Tạo schema + extension pgvector khi Postgres khởi động lần đầu
docs/                 # SRS, DDD, ERD, thiết kế DB schema
```

## Bắt đầu (dev local)

1. Clone repo, `cd toeic-ai-platform`
2. `cp .env.example .env` rồi điền giá trị thật (đặc biệt `LLM_API_KEY`)
3. `docker compose up -d --build`
4. Traefik dashboard: http://localhost:8080
5. RabbitMQ UI: http://localhost:15672
6. MinIO Console: http://localhost:9001

Mỗi service NestJS/FastAPI có `package.json`/`requirements.txt` RIÊNG — không dùng chung node_modules/venv giữa các service.
