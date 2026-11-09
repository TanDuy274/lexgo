import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTranslations1786633454020 implements MigrationInterface {
  name = 'AddTranslations1786633454020';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD "translation" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" ADD "translation" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."choices" ADD "translation" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."choices" DROP COLUMN "translation"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "translation"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP COLUMN "translation"`,
    );
  }
}
