-- Đổi gốc URL file MinIO đã lưu trong DB (vd. http://localhost:9000 → https://demo.example.com).
--
-- content-svc / ai-svc / script seed lưu URL TUYỆT ĐỐI của object MinIO vào DB (audio_url, image_url,
-- intro_audio_url, payload JSON của job AI...). Seed trên máy dev nên đều là http://localhost:9000/...,
-- trình duyệt ngoài internet không tải được. Script quét mọi cột text / varchar / json / jsonb trong các
-- schema service và thay chuỗi gốc. Chạy lại nhiều lần không sao (đã đổi thì không còn khớp).
-- Chạy SAU khi seed / restore dump, và chạy lại nếu seed thêm (seed vẫn ghi localhost:9000).
--
--   docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
--     sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v old=http://localhost:9000 -v new=https://demo.example.com' \
--     < scripts/deploy/rewrite-media-urls.sql
--
-- Muốn quay lại như cũ: chạy lại với old/new đảo nhau.

\set ON_ERROR_STOP on
SELECT set_config('rewrite.old', :'old', false), set_config('rewrite.new', :'new', false);

DO $$
DECLARE
  o text := current_setting('rewrite.old');
  n text := current_setting('rewrite.new');
  c record;
  cnt bigint;
BEGIN
  IF o = '' OR n = '' OR o = n THEN
    RAISE EXCEPTION 'Cần truyền -v old=... -v new=... (khác nhau, không rỗng)';
  END IF;
  FOR c IN
    SELECT table_schema, table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema IN ('content_svc', 'ai_svc', 'practice_svc', 'user_svc', 'analytics_svc')
      AND data_type IN ('text', 'character varying', 'json', 'jsonb')
      AND is_generated = 'NEVER'
      AND (table_schema, table_name) IN (
        SELECT table_schema, table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE')
  LOOP
    IF c.data_type IN ('json', 'jsonb') THEN
      EXECUTE format('UPDATE %I.%I SET %I = replace(%I::text, $1, $2)::%s WHERE %I::text LIKE $3',
                     c.table_schema, c.table_name, c.column_name, c.column_name, c.data_type, c.column_name)
        USING o, n, '%' || o || '%';
    ELSE
      EXECUTE format('UPDATE %I.%I SET %I = replace(%I, $1, $2) WHERE %I LIKE $3',
                     c.table_schema, c.table_name, c.column_name, c.column_name, c.column_name)
        USING o, n, '%' || o || '%';
    END IF;
    GET DIAGNOSTICS cnt = ROW_COUNT;
    IF cnt > 0 THEN
      RAISE NOTICE '%.%.%: % dòng', c.table_schema, c.table_name, c.column_name, cnt;
    END IF;
  END LOOP;
END $$;
