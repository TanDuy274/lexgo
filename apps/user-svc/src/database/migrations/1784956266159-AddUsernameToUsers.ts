import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUsernameToUsers1784956266159 implements MigrationInterface {
  name = 'AddUsernameToUsers1784956266159';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Thêm cột username cho phép NULL tạm thời
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" ADD COLUMN IF NOT EXISTS "username" character varying(50)`,
    );
    // Backfill: gán username = email prefix cho user đã có (môi trường dev)
    await queryRunner.query(
      `UPDATE "user_svc"."users" SET "username" = CONCAT('user_', SUBSTRING(REPLACE(id::text, '-', ''), 1, 8)) WHERE "username" IS NULL`,
    );
    // Đặt NOT NULL sau khi backfill
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" ALTER COLUMN "username" SET NOT NULL`,
    );
    // Thêm UNIQUE constraint
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" ADD CONSTRAINT "UQ_users_username" UNIQUE ("username")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" DROP CONSTRAINT IF EXISTS "UQ_users_username"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" DROP COLUMN IF EXISTS "username"`,
    );
  }
}
