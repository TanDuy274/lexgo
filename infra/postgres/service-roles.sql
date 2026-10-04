-- Mỗi service một user Postgres, chỉ có quyền trên schema của mình (database-per-service ở tầng DB):
-- query sang schema service khác báo "permission denied" thay vì âm thầm chạy được.
--
-- Chạy được nhiều lần (tạo user nếu chưa có, đặt lại mật khẩu, chuyển quyền sở hữu mọi bảng / sequence /
-- kiểu enum của schema cho user đó). Chạy bằng user quản trị (POSTGRES_USER, superuser); mật khẩu đọc từ
-- biến môi trường *_SVC_DB_PASSWORD của container postgres (docker-compose.yml):
--   - volume mới: tự chạy lúc Postgres khởi tạo (docker-entrypoint-initdb.d, sau init.sql)
--   - DB đang có: docker compose exec postgres bash /opt/lexgo/service-roles.sh
--   - sau khi restore dump (dump ghi chủ sở hữu cũ) hoặc chạy migration bằng user quản trị: chạy lại
-- User quản trị vẫn là superuser: backup / restore / script quản trị không đổi.

\getenv user_svc_pw USER_SVC_DB_PASSWORD
\getenv content_svc_pw CONTENT_SVC_DB_PASSWORD
\getenv practice_svc_pw PRACTICE_SVC_DB_PASSWORD
\getenv analytics_svc_pw ANALYTICS_SVC_DB_PASSWORD
\getenv ai_svc_pw AI_SVC_DB_PASSWORD

-- Không in kết quả (chứa mật khẩu) ra màn hình / log
\o /dev/null
SELECT set_config('lexgo.user_svc_pw', :'user_svc_pw', false),
       set_config('lexgo.content_svc_pw', :'content_svc_pw', false),
       set_config('lexgo.practice_svc_pw', :'practice_svc_pw', false),
       set_config('lexgo.analytics_svc_pw', :'analytics_svc_pw', false),
       set_config('lexgo.ai_svc_pw', :'ai_svc_pw', false),
       set_config('lexgo.admin_role', current_user, false);
\o

DO $$
DECLARE
  svc text;
  pw text;
  admin_role text := current_setting('lexgo.admin_role');
  r record;
BEGIN
  FOREACH svc IN ARRAY ARRAY['user_svc', 'content_svc', 'practice_svc', 'analytics_svc', 'ai_svc'] LOOP
    pw := current_setting('lexgo.' || svc || '_pw');
    IF coalesce(pw, '') = '' THEN
      RAISE EXCEPTION 'Thiếu mật khẩu cho user %', svc;
    END IF;

    -- Tên user = tên schema
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = svc) THEN
      EXECUTE format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', svc, pw);
    ELSE
      EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', svc, pw);
    END IF;
    EXECUTE format('ALTER ROLE %I SET search_path = %I, public', svc, svc);

    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', svc);
    EXECUTE format('ALTER SCHEMA %I OWNER TO %I', svc, svc);
    EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', svc);

    -- Bảng (đổi chủ bảng kéo theo index và sequence gắn với cột của bảng) và view
    FOR r IN
      SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = svc AND c.relkind IN ('r', 'p', 'v', 'm')
    LOOP
      EXECUTE format('ALTER %s %I.%I OWNER TO %I',
        CASE r.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END,
        svc, r.relname, svc);
    END LOOP;
    -- Sequence đứng riêng (không gắn với cột nào)
    FOR r IN
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = svc AND c.relkind = 'S'
        AND NOT EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype IN ('a', 'i'))
    LOOP
      EXECUTE format('ALTER SEQUENCE %I.%I OWNER TO %I', svc, r.relname, svc);
    END LOOP;
    -- Kiểu enum / domain (TypeORM tạo enum trong schema của service)
    FOR r IN
      SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = svc AND t.typtype IN ('e', 'd')
    LOOP
      EXECUTE format('ALTER TYPE %I.%I OWNER TO %I', svc, r.typname, svc);
    END LOOP;

    -- Lỡ chạy migration bằng user quản trị: bảng mới vẫn dùng được ngay (chạy lại script để đổi chủ)
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT ALL ON TABLES TO %I',
                   admin_role, svc, svc);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT ALL ON SEQUENCES TO %I',
                   admin_role, svc, svc);
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT ALL ON TYPES TO %I',
                   admin_role, svc, svc);
  END LOOP;

  -- Schema public chỉ chứa extension (vector, uuid-ossp): dùng được, không tạo gì thêm vào đó
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
END $$;

-- Kiểm tra nhanh: user nào sở hữu gì
SELECT n.nspname AS schema, pg_get_userbyid(n.nspowner) AS owner,
       (SELECT count(*) FROM pg_class c WHERE c.relnamespace = n.oid AND c.relkind IN ('r', 'p')
          AND pg_get_userbyid(c.relowner) <> n.nspname) AS tables_not_owned_by_service
FROM pg_namespace n WHERE n.nspname IN ('user_svc', 'content_svc', 'practice_svc', 'analytics_svc', 'ai_svc')
ORDER BY 1;
