import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1786869774579 implements MigrationInterface {
  name = 'Init1786869774579';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" ADD "example_image_url" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" ADD "example_explanation" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" DROP COLUMN "example_explanation"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."parts" DROP COLUMN "example_image_url"`,
    );
  }
}
