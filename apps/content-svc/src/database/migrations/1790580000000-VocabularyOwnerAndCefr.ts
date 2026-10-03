import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Từ vựng:
 * - `owner_id`: từ cá nhân của học viên (lưu nhanh khi xem lại bài) — chỉ chủ sở hữu thấy, không vào
 *   kho chung. NULL = từ của kho chung.
 * - Độ khó chỉ dùng thang CEFR: đổi giá trị cũ easy / medium / hard → A2 / B1 / B2.
 */
export class VocabularyOwnerAndCefr1790580000000 implements MigrationInterface {
  name = 'VocabularyOwnerAndCefr1790580000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "content_svc"."vocabulary" ADD "owner_id" uuid`);
    await q.query(
      `CREATE INDEX "IDX_09c2f3b510ef082582831e8ef5" ON "content_svc"."vocabulary" ("owner_id")`,
    );
    await q.query(`
      UPDATE content_svc.vocabulary SET difficulty = CASE difficulty
        WHEN 'easy' THEN 'A2' WHEN 'medium' THEN 'B1' WHEN 'hard' THEN 'B2' END
      WHERE difficulty IN ('easy', 'medium', 'hard')`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX "content_svc"."IDX_09c2f3b510ef082582831e8ef5"`);
    await q.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP COLUMN "owner_id"`,
    );
  }
}
