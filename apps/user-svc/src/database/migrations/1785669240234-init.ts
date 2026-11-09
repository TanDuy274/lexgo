import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1785669240234 implements MigrationInterface {
  name = 'Init1785669240234';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" DROP CONSTRAINT "FK_oauth_accounts_user"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."email_verification_tokens" DROP CONSTRAINT "FK_email_verification_user"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" DROP CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4"`,
    );
    await queryRunner.query(
      `DROP INDEX "user_svc"."IDX_oauth_accounts_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "user_svc"."IDX_refresh_tokens_token_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" DROP CONSTRAINT "UQ_oauth_provider_uid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" DROP COLUMN "user_id_col"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD CONSTRAINT "UQ_a7838d2ba25be1342091b6695f1" UNIQUE ("token_hash")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_22a05e92f51a983475f9281d3b" ON "user_svc"."oauth_accounts"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a7838d2ba25be1342091b6695f" ON "user_svc"."refresh_tokens"  ("token_hash") `,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" ADD CONSTRAINT "UQ_718d50662bb5b6cbe28ea6329e9" UNIQUE ("provider", "provider_uid")`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" ADD CONSTRAINT "FK_22a05e92f51a983475f9281d3b0" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."email_verification_tokens" ADD CONSTRAINT "FK_fdcb77f72f529bf65c95d72a147" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" DROP CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."email_verification_tokens" DROP CONSTRAINT "FK_fdcb77f72f529bf65c95d72a147"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" DROP CONSTRAINT "FK_22a05e92f51a983475f9281d3b0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" DROP CONSTRAINT "UQ_718d50662bb5b6cbe28ea6329e9"`,
    );
    await queryRunner.query(
      `DROP INDEX "user_svc"."IDX_a7838d2ba25be1342091b6695f"`,
    );
    await queryRunner.query(
      `DROP INDEX "user_svc"."IDX_22a05e92f51a983475f9281d3b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" DROP CONSTRAINT "UQ_a7838d2ba25be1342091b6695f1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD "user_id_col" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" ADD CONSTRAINT "UQ_oauth_provider_uid" UNIQUE ("provider", "provider_uid")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_refresh_tokens_token_hash" ON "user_svc"."refresh_tokens" USING btree ("token_hash") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_oauth_accounts_user_id" ON "user_svc"."oauth_accounts" USING btree ("user_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."refresh_tokens" ADD CONSTRAINT "FK_3ddc983c5f7bcf132fd8732c3f4" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."email_verification_tokens" ADD CONSTRAINT "FK_email_verification_user" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."oauth_accounts" ADD CONSTRAINT "FK_oauth_accounts_user" FOREIGN KEY ("user_id") REFERENCES "user_svc"."users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }
}
