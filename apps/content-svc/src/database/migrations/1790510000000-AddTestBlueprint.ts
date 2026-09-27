import { MigrationInterface, QueryRunner } from 'typeorm';

/** Khung đề cho Mini test / khung tùy chỉnh / luyện Part: { parts: { P3: { groups: 4 }, P5: { questions: 10 } } }.
 *  Full test luôn dùng khung chuẩn (docs/chuan_de_toeic_lr.md §2), không cần lưu. */
export class AddTestBlueprint1790510000000 implements MigrationInterface {
  name = 'AddTestBlueprint1790510000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."tests" ADD COLUMN IF NOT EXISTS "blueprint" jsonb`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."tests" DROP COLUMN IF EXISTS "blueprint"`,
    );
  }
}
