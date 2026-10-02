import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Người tạo câu (soạn tay / người yêu cầu lô AI) và việc người duyệt xác nhận độ khó.
 * Câu AI thuộc kho đề chỉ duyệt được khi đã xác nhận độ khó (docs/api-contracts/ai-generation.md).
 * Dữ liệu cũ: người tạo lấy từ phiên bản đầu tiên (question_revisions v1) nếu có.
 */
export class AddQuestionCreatorAndDifficultyConfirm1790560000000 implements MigrationInterface {
  name = 'AddQuestionCreatorAndDifficultyConfirm1790560000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD "created_by" uuid`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD "difficulty_confirmed_by" uuid`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD "difficulty_confirmed_at" TIMESTAMP`,
    );
    await q.query(`
      UPDATE content_svc.questions q SET created_by = r.created_by
      FROM content_svc.question_revisions r
      WHERE r.question_id = q.id AND r.version_no = 1 AND r.created_by IS NOT NULL`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "difficulty_confirmed_at"`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "difficulty_confirmed_by"`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "created_by"`,
    );
  }
}
