import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Quyền `ai.maintain` chỉ dùng cho route ai-svc `POST /generate/embeddings/backfill`, đã gỡ
 * (job sinh câu tự tạo embedding). Bỏ khỏi danh mục để trang Phân quyền không còn quyền vô tác dụng;
 * role_permissions xóa theo (ON DELETE CASCADE).
 */
export class DropAiMaintainPermission1794300000000 implements MigrationInterface {
  name = 'DropAiMaintainPermission1794300000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `DELETE FROM "user_svc"."permissions" WHERE "code" = 'ai.maintain'`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `INSERT INTO "user_svc"."permissions" ("code", "description")
       VALUES ('ai.maintain', 'Bảo trì AI (tạo lại embedding)')
       ON CONFLICT ("code") DO NOTHING`,
    );
    await q.query(
      `INSERT INTO "user_svc"."role_permissions" ("role_id", "permission_id")
       SELECT r."id", p."id" FROM "user_svc"."roles" r, "user_svc"."permissions" p
       WHERE r."name" = 'admin' AND p."code" = 'ai.maintain'
       ON CONFLICT DO NOTHING`,
    );
  }
}
