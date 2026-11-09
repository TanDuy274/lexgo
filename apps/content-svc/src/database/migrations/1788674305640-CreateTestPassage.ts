import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestPassage1788674305640 implements MigrationInterface {
  name = 'CreateTestPassage1788674305640';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "content_svc"."test_passages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "test_id" uuid NOT NULL, "passage_id" uuid NOT NULL, "order_no" integer NOT NULL, "intro_text" text, "audio_url" character varying(500), CONSTRAINT "PK_8f310ba8ec8c749519aab1ba1fe" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TYPE "content_svc"."tests_status_enum" ADD VALUE 'processing'`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_passages" ADD CONSTRAINT "FK_8c811dc1c52f4f84996301d7479" FOREIGN KEY ("test_id") REFERENCES "content_svc"."tests"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_passages" ADD CONSTRAINT "FK_a77d2667ea672d9cacdfd681b10" FOREIGN KEY ("passage_id") REFERENCES "content_svc"."passages"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_passages" DROP CONSTRAINT "FK_a77d2667ea672d9cacdfd681b10"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_passages" DROP CONSTRAINT "FK_8c811dc1c52f4f84996301d7479"`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."tests_status_enum_old" AS ENUM('draft', 'published', 'archived')`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."tests" ALTER COLUMN "status" TYPE "content_svc"."tests_status_enum_old" USING "status"::"text"::"content_svc"."tests_status_enum_old"`,
    );
    await queryRunner.query(`DROP TYPE "content_svc"."tests_status_enum"`);
    await queryRunner.query(
      `ALTER TYPE "content_svc"."tests_status_enum_old" RENAME TO "tests_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "content_svc"."test_passages"`);
  }
}
