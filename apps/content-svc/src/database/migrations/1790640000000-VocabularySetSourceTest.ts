import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bộ từ của một đề luyện ("Từ vựng · Luyện Part 7 · Bộ 2"): học viên làm đề xong được gợi ý học bộ này.
 * Tham chiếu mềm (cùng schema nhưng đề có thể lưu trữ / xoá mềm, bộ vẫn giữ).
 */
export class VocabularySetSourceTest1790640000000 implements MigrationInterface {
  name = 'VocabularySetSourceTest1790640000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary_sets" ADD COLUMN "source_test_id" uuid`,
    );
    await q.query(
      `CREATE INDEX "IDX_vocabulary_sets_source_test" ON "content_svc"."vocabulary_sets" ("source_test_id")`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "content_svc"."IDX_vocabulary_sets_source_test"`);
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary_sets" DROP COLUMN "source_test_id"`,
    );
  }
}
