import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1785668095336 implements MigrationInterface {
  name = 'Init1785668095336';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT "FK_275f99133c07faa04deeda6e489"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."test_questions" DROP CONSTRAINT "FK_5badfac5ec550e555213ad2e5bc"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "content_svc"."IDX_5badfac5ec550e555213ad2e5b"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "content_svc"."IDX_275f99133c07faa04deeda6e48"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" ADD "standard_question_count" integer`,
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
      `ALTER TABLE "content_svc"."parts" DROP COLUMN "standard_question_count"`,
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
