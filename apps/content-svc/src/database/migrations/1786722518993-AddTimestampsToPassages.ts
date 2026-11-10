import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTimestampsToPassages1786722518993 implements MigrationInterface {
  name = 'AddTimestampsToPassages1786722518993';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD "created_at" TIMESTAMP NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD "updated_at" TIMESTAMP NOT NULL DEFAULT now()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP COLUMN "updated_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP COLUMN "created_at"`,
    );
  }
}
