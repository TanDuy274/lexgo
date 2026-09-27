import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Trình soạn câu hỏi (đợt A): người soạn "Lưu nháp" (draft) hoặc "Gửi duyệt" (pending);
 * admin trả lại phải ghi lý do (review_note), người soạn thấy lý do trong trình soạn.
 * Thêm group_order: thứ tự câu trong nhóm, không phụ thuộc đề.
 */
export class AddQuestionDraftAndReviewNote1790520000000
  implements MigrationInterface
{
  name = 'AddQuestionDraftAndReviewNote1790520000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TYPE "content_svc"."questions_review_status_enum" ADD VALUE IF NOT EXISTS 'draft' BEFORE 'pending'`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD COLUMN IF NOT EXISTS "review_note" text`,
    );
    // Thứ tự câu trong nhóm (trước đây chỉ suy được từ số câu trong đề)
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD COLUMN IF NOT EXISTS "group_order" smallint`,
    );
    await q.query(`
      WITH ranked AS (
        SELECT qq.id,
               ROW_NUMBER() OVER (
                 PARTITION BY qq.passage_id
                 ORDER BY (SELECT MIN(tq.order_no) FROM content_svc.test_questions tq
                           WHERE tq.question_id = qq.id) NULLS LAST, qq.created_at, qq.id
               ) AS n
        FROM content_svc.questions qq
        WHERE qq.passage_id IS NOT NULL
      )
      UPDATE content_svc.questions qq SET group_order = r.n FROM ranked r WHERE r.id = qq.id`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN IF EXISTS "group_order"`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN IF EXISTS "review_note"`,
    );
    // Postgres không bỏ được một giá trị enum; đưa câu nháp về pending
    await q.query(
      `UPDATE "content_svc"."questions" SET "review_status" = 'pending' WHERE "review_status" = 'draft'`,
    );
  }
}
