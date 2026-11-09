import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dọn phần chưa từng dùng (rà soát 09/11/2026, bảng / cột đều rỗng):
 * - `question_vocabulary`: liên kết câu ↔ từ không có luồng nào ghi; từ của câu làm sai lấy bằng cách
 *   khớp nội dung (`POST /vocabulary/from-questions`), bộ từ theo đề lấy từ `vocabulary_sets.source_test_id`.
 * - `vocabulary.embedding`: không tạo vector cho từ vựng; tìm kiếm ngữ nghĩa dùng embedding của câu hỏi và kho tri thức.
 */
export class DropUnusedVocabularyLinks1790670000000 implements MigrationInterface {
  name = 'DropUnusedVocabularyLinks1790670000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "content_svc"."question_vocabulary"`);
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP COLUMN IF EXISTS "embedding"`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" ADD COLUMN "embedding" vector(1536)`,
    );
    await q.query(
      `CREATE TABLE "content_svc"."question_vocabulary" (
         "question_id" uuid NOT NULL,
         "vocabulary_id" uuid NOT NULL,
         CONSTRAINT "PK_question_vocabulary" PRIMARY KEY ("question_id", "vocabulary_id"),
         CONSTRAINT "FK_question_vocabulary_question" FOREIGN KEY ("question_id")
           REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE,
         CONSTRAINT "FK_question_vocabulary_vocabulary" FOREIGN KEY ("vocabulary_id")
           REFERENCES "content_svc"."vocabulary"("id") ON DELETE CASCADE
       )`,
    );
  }
}
