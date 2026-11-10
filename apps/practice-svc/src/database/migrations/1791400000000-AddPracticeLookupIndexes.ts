import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Index cho các truy vấn nóng của practice_svc (rà soát 10/11/2026, SRS B.6):
 * - `attempts (user_id, submitted_at)`: lịch sử, dashboard, streak, danh sách đề đã làm.
 *   Đề đã làm lọc thêm `test_id` trong tập lượt của một học viên nên không cần index riêng cho `test_id`.
 * - `learning_paths (user_id, status)`: lộ trình hiện tại.
 * - Khóa ngoại Postgres không tự tạo index: `attempt_answers.attempt_id`, `attempt_answer_gradings.attempt_answer_id`,
 *   `learning_path_modules.path_id`, `learning_path_tasks.module_id` (join báo cáo, nạp lộ trình, xóa cascade).
 *   `attempt_scores.attempt_id` đã có unique (attempt_id, skill).
 */
export class AddPracticeLookupIndexes1791400000000 implements MigrationInterface {
  name = 'AddPracticeLookupIndexes1791400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_attempts_user_submitted" ON "practice_svc"."attempts" ("user_id", "submitted_at")`,
    );
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_attempt_answers_attempt" ON "practice_svc"."attempt_answers" ("attempt_id")`,
    );
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_attempt_answer_gradings_answer" ON "practice_svc"."attempt_answer_gradings" ("attempt_answer_id")`,
    );
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_learning_paths_user_status" ON "practice_svc"."learning_paths" ("user_id", "status")`,
    );
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_learning_path_modules_path" ON "practice_svc"."learning_path_modules" ("path_id")`,
    );
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_learning_path_tasks_module" ON "practice_svc"."learning_path_tasks" ("module_id")`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const name of [
      'IDX_learning_path_tasks_module',
      'IDX_learning_path_modules_path',
      'IDX_learning_paths_user_status',
      'IDX_attempt_answer_gradings_answer',
      'IDX_attempt_answers_attempt',
      'IDX_attempts_user_submitted',
    ]) {
      await q.query(`DROP INDEX IF EXISTS "practice_svc"."${name}"`);
    }
  }
}
