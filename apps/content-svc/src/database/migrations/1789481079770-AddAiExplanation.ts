import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAiExplanation1789481079770 implements MigrationInterface {
  name = 'AddAiExplanation1789481079770';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" ADD "ai_explanation" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "ai_explanation"`,
    );
  }
}
