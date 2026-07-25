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

## Quản lý Database & Migrations (TypeORM)

Mỗi microservice (`user-svc`, `content-svc`, `practice-svc`) quản lý một Schema độc lập trong cùng một Database PostgreSQL. Bạn phải thực thi các lệnh migration bên trong thư mục của từng service.

### 1. Reset Database (Khi DB bị lỗi / rác)
Nếu database bị lỗi trạng thái hoặc migration bị xung đột (ví dụ: lỗi "Enum already exists"), cách sạch nhất là xóa Schema đi tạo lại. Mở công cụ quản lý DB (DBeaver, TablePlus) và chạy:
```sql
DROP SCHEMA IF EXISTS user_svc CASCADE;
DROP SCHEMA IF EXISTS practice_svc CASCADE;
DROP SCHEMA IF EXISTS content_svc CASCADE;

CREATE SCHEMA user_svc;
CREATE SCHEMA practice_svc;
CREATE SCHEMA content_svc;
```
*(Lưu ý: Lệnh này xóa toàn bộ dữ liệu, chỉ dùng ở môi trường Dev).*

### 2. Chạy (Apply) Migrations
Sau khi Schema đã sẵn sàng (hoặc reset), lần lượt vào từng service để chạy migration tạo bảng:

```bash
# 1. Chạy migration cho user-svc
cd apps/user-svc
npm run migration:run

# 2. Chạy migration cho content-svc
cd ../content-svc
npm run migration:run

# 3. Chạy migration cho practice-svc
cd ../practice-svc
npm run migration:run
```

### 3. Tạo (Generate) Migrations mới khi đổi Entity
Khi bạn sửa code trong các file `*.entity.ts`, bạn cần sinh file migration mới:
```bash
# Bắt buộc phải cd vào đúng service cần tạo
cd apps/user-svc

# Sinh ra file migration mới (thay 'update_xxx' bằng tên mô tả thay đổi)
npm run migration:generate -- -n update_xxx
```

**Lưu ý quan trọng về file `data-source.ts`**: 
File `data-source.ts` ở thư mục gốc của mỗi service được dùng cho CLI của TypeORM. Hãy đảm bảo thuộc tính `schema: '...'` trong file này được cấu hình đúng với tên service (VD: `schema: 'practice_svc'`) để tránh việc bảng `migrations` bị tạo nhầm sang schema của service khác.
