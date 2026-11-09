import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddImageUrlToQuestions1786865623178 implements MigrationInterface {
  name = 'AddImageUrlToQuestions1786865623178';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" ADD "image_url" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "image_url"`,
    );
  }
}
