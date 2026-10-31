-- Chạy tự động 1 lần duy nhất khi Postgres khởi tạo volume rỗng lần đầu
-- (docker-entrypoint-initdb.d chỉ chạy khi /var/lib/postgresql/data đang trống)

CREATE EXTENSION IF NOT EXISTS vector;
-- Migration TypeORM dùng uuid_generate_v4() (user-svc, practice-svc); user của service không có quyền tạo extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE SCHEMA IF NOT EXISTS user_svc;
CREATE SCHEMA IF NOT EXISTS content_svc;
CREATE SCHEMA IF NOT EXISTS practice_svc;
CREATE SCHEMA IF NOT EXISTS analytics_svc;
CREATE SCHEMA IF NOT EXISTS ai_svc;