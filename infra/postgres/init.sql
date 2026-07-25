-- Chạy tự động 1 lần duy nhất khi Postgres khởi tạo volume rỗng lần đầu
-- (docker-entrypoint-initdb.d chỉ chạy khi /var/lib/postgresql/data đang trống)

CREATE EXTENSION IF NOT EXISTS vector;

CREATE SCHEMA IF NOT EXISTS user_svc;
CREATE SCHEMA IF NOT EXISTS content_svc;
CREATE SCHEMA IF NOT EXISTS practice_svc;
CREATE SCHEMA IF NOT EXISTS analytics_svc;
CREATE SCHEMA IF NOT EXISTS ai_svc;