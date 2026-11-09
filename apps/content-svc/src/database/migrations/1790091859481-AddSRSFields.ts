import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSRSFields1790091859481 implements MigrationInterface {
  name = 'AddSRSFields1790091859481';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."user_vocabulary_progress" ADD "ease_factor" real NOT NULL DEFAULT '2.5'`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."user_vocabulary_progress" ADD "interval_days" integer NOT NULL DEFAULT '0'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."user_vocabulary_progress" DROP COLUMN "interval_days"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."user_vocabulary_progress" DROP COLUMN "ease_factor"`,
    );
  }
}
