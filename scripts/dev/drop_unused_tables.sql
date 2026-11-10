-- Xóa bảng của các service Python không còn model (rà soát 09/11/2026). analytics-svc / ai-svc tạo bảng bằng
-- create_all lúc khởi động và không có migration, nên bảng đã bỏ khỏi code vẫn nằm lại trên DB cũ.
-- Chạy một lần trên mỗi máy (local, demo) sau khi cập nhật code; chạy lại không sao (IF EXISTS).
--
--   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/drop_unused_tables.sql
--
-- - analytics_svc.user_format_stats: không luồng nào ghi; năng lực theo dạng câu nằm ở skill_mastery (listening_format).
-- - ai_svc.ai_error_analyses: route /explain cũ (không RAG) đã bỏ; giải thích AI cache ở content_svc.questions.
-- - ai_svc.learning_roadmaps: luồng lộ trình cũ; lộ trình lưu ở practice_svc.learning_paths.
-- - analytics_svc.user_skill_stats.insight: cột của model cũ, model hiện tại không có (nhận xét theo Part
--   lấy từ PART_INSIGHTS trong code).
DROP TABLE IF EXISTS analytics_svc.user_format_stats;
DROP TABLE IF EXISTS ai_svc.ai_error_analyses;
DROP TABLE IF EXISTS ai_svc.learning_roadmaps;
ALTER TABLE IF EXISTS analytics_svc.user_skill_stats DROP COLUMN IF EXISTS insight;
