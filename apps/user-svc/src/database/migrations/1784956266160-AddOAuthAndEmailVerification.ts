import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOAuthAndEmailVerification1784956266160 implements MigrationInterface {
  name = 'AddOAuthAndEmailVerification1784956266160';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. password_hash: NOT NULL → NULL (cho Google OAuth user)
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" ALTER COLUMN "password_hash" DROP NOT NULL`,
    );

    // 2. Bảng oauth_accounts
    await queryRunner.query(`
      CREATE TABLE "user_svc"."oauth_accounts" (
        "id"             uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id"        uuid NOT NULL,
        "provider"       character varying(20) NOT NULL,
        "provider_uid"   character varying NOT NULL,
        "provider_email" character varying,
        "created_at"     TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_oauth_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_oauth_provider_uid" UNIQUE ("provider", "provider_uid")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_accounts_user_id" ON "user_svc"."oauth_accounts" ("user_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "user_svc"."oauth_accounts"
        ADD CONSTRAINT "FK_oauth_accounts_user"
        FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE
    `);

    // 3. Bảng email_verification_tokens
    await queryRunner.query(`
      CREATE TABLE "user_svc"."email_verification_tokens" (
        "id"         uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id"    uuid NOT NULL,
        "token_hash" character varying NOT NULL,
        "expires_at" TIMESTAMP NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_email_verification_tokens" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_email_verification_token_hash" UNIQUE ("token_hash")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "user_svc"."email_verification_tokens"
        ADD CONSTRAINT "FK_email_verification_user"
        FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE
    `);

    // 4. refresh_tokens: thêm unique index + grace period columns
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_refresh_tokens_token_hash" ON "user_svc"."refresh_tokens" ("token_hash")`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD COLUMN IF NOT EXISTS "used_at" TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD COLUMN IF NOT EXISTS "replaced_by_token_hash" character varying`,
    );
    // Thêm cột user_id để dùng trực tiếp (không phải chỉ qua relation)
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD COLUMN IF NOT EXISTS "user_id_col" uuid`,
    );
    // Backfill user_id_col từ FK (đã có user_id FK trước đó)
    await queryRunner.query(
      `UPDATE "user_svc"."refresh_tokens" rt SET "user_id_col" = rt.user_id WHERE rt.user_id_col IS NULL`,
    );
    // Đổi tên cột user_id (nếu cần, TypeORM đã map qua JoinColumn)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" DROP COLUMN IF EXISTS "replaced_by_token_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" DROP COLUMN IF EXISTS "used_at"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "user_svc"."IDX_refresh_tokens_token_hash"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "user_svc"."email_verification_tokens"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "user_svc"."oauth_accounts"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."users" ALTER COLUMN "password_hash" SET NOT NULL`,
    );
  }
}
