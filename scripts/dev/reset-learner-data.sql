-- Xóa dữ liệu người học tạo ra lúc phát triển / kiểm thử (lượt làm bài, analytics, lộ trình, log AI).
-- Chạy TRƯỚC khi nạp lại ngân hàng câu hỏi (npm run seed:content -- --reset trong apps/content-svc),
-- vì các bảng này trỏ tới id câu hỏi / đề cũ.
--
--   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/reset-learner-data.sql
--
-- Giữ nguyên: tài khoản, vai trò, mục tiêu thi của người dùng, bảng quy đổi điểm, migrations,
-- taxonomy / từ vựng / kho tri thức của content-svc. Bảng không tồn tại trên máy (khác nhánh) thì bỏ qua.

DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    -- practice-svc
    'practice_svc.attempt_answer_gradings',
    'practice_svc.attempt_answers',
    'practice_svc.attempt_scores',
    'practice_svc.attempts',
    'practice_svc.learning_path_tasks',
    'practice_svc.learning_path_modules',
    'practice_svc.learning_paths',
    -- analytics-svc
    'analytics_svc.answer_events',
    'analytics_svc.processed_attempts',
    'analytics_svc.question_calibration',
    'analytics_svc.score_predictions',
    'analytics_svc.skill_mastery',
    'analytics_svc.skill_mastery_history',
    'analytics_svc.user_format_stats',
    'analytics_svc.user_skill_stats',
    -- ai-svc
    'ai_svc.ai_error_analyses',
    'ai_svc.ai_generation_jobs',
    'ai_svc.ai_label_feedback',
    'ai_svc.learning_roadmaps',
    'ai_svc.recommendation_logs',
    -- content-svc: tiến độ học từ vựng và nghe chép của người học
    'content_svc.user_vocabulary_progress',
    'content_svc.dictation_progress'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('TRUNCATE %s CASCADE', t);
      RAISE NOTICE 'Đã xóa %', t;
    ELSE
      RAISE NOTICE 'Bỏ qua % (không có trên máy này)', t;
    END IF;
  END LOOP;

  -- Đề sinh riêng cho từng học viên (luyện điểm yếu, task lộ trình): lượt làm và lộ trình đã xóa ở trên
  -- nên các đề này không còn ai dùng. Xóa mềm để không lẫn vào lần chạy persona / demo sau.
  IF to_regclass('content_svc.tests') IS NOT NULL THEN
    UPDATE content_svc.tests SET deleted_at = now() WHERE is_ai_generated AND deleted_at IS NULL;
  END IF;

  -- Refresh token đã hết hạn
  IF to_regclass('user_svc.refresh_tokens') IS NOT NULL THEN
    DELETE FROM user_svc.refresh_tokens WHERE expires_at < now();
  END IF;
END $$;

-- Bảng còn dữ liệu trong các schema trên: ngoài bảng quy đổi điểm và migrations,
-- bảng nào còn dòng là bảng mới cần cân nhắc thêm vào danh sách
SELECT table_schema || '.' || table_name AS bang_con_du_lieu,
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS so_dong
FROM information_schema.tables
WHERE table_schema IN ('practice_svc', 'analytics_svc', 'ai_svc') AND table_type = 'BASE TABLE'
  AND (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int > 0
ORDER BY 1;
