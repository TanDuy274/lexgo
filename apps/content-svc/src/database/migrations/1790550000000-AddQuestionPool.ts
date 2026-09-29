import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Kho của câu hỏi: `exam` (dùng cho đề đo năng lực: Full test, Mini test mixed) hoặc `practice`
 * (đề luyện Part, Mini Nghe/Đọc, bài luyện điểm yếu). Một câu chỉ thuộc một kho, để câu của đề đo
 * không bị lộ qua bài luyện (xem src/modules/tests/question-pool.ts).
 * Dữ liệu cũ: câu AI không nằm trong đề đo nào → practice; còn lại → exam.
 */
export class AddQuestionPool1790550000000 implements MigrationInterface {
  name = 'AddQuestionPool1790550000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TYPE "content_svc"."questions_pool_enum" AS ENUM('exam', 'practice')`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD "pool" "content_svc"."questions_pool_enum" NOT NULL DEFAULT 'exam'`,
    );
    await q.query(`
      UPDATE content_svc.questions q SET pool = 'practice'
      WHERE q.source = 'ai' AND NOT EXISTS (
        SELECT 1 FROM content_svc.test_questions tq
        JOIN content_svc.tests t ON t.id = tq.test_id
        WHERE tq.question_id = q.id AND NOT t.is_ai_generated
          AND (t.type = 'full_test' OR (t.type = 'mini_test' AND t.skill = 'mixed'))
          AND t.status <> 'archived' AND t.deleted_at IS NULL)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "content_svc"."questions" DROP COLUMN "pool"`);
    await q.query(`DROP TYPE "content_svc"."questions_pool_enum"`);
  }
}
