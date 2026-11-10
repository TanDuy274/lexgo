import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1785770737571 implements MigrationInterface {
  name = 'Init1785770737571';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT IF EXISTS "FK_275f99133c07faa04deeda6e489"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT IF EXISTS "FK_5badfac5ec550e555213ad2e5bc"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "content_svc"."IDX_5badfac5ec550e555213ad2e5b"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "content_svc"."IDX_275f99133c07faa04deeda6e48"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" ADD COLUMN IF NOT EXISTS "direction_audio_url" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" ADD COLUMN IF NOT EXISTS "direction_text" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."exams" ADD COLUMN IF NOT EXISTS "intro_audio_url" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."exams" ADD COLUMN IF NOT EXISTS "intro_text" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" ADD CONSTRAINT "FK_5badfac5ec550e555213ad2e5bc" FOREIGN KEY ("test_id") REFERENCES "content_svc"."tests"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" ADD CONSTRAINT "FK_275f99133c07faa04deeda6e489" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT "FK_275f99133c07faa04deeda6e489"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT "FK_5badfac5ec550e555213ad2e5bc"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" DROP COLUMN "direction_text"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" DROP COLUMN "direction_audio_url"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."exams" DROP COLUMN "intro_text"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."exams" DROP COLUMN "intro_audio_url"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_275f99133c07faa04deeda6e48" ON "content_svc"."test_questions" USING btree ("question_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5badfac5ec550e555213ad2e5b" ON "content_svc"."test_questions" USING btree ("test_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" ADD CONSTRAINT "FK_5badfac5ec550e555213ad2e5bc" FOREIGN KEY ("test_id") REFERENCES "content_svc"."tests"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" ADD CONSTRAINT "FK_275f99133c07faa04deeda6e489" FOREIGN KEY ("question_id") REFERENCES "content_svc"."questions"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
  }
}
