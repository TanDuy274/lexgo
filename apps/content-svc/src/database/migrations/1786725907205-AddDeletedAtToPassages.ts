import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeletedAtToPassages1786725907205 implements MigrationInterface {
  name = 'AddDeletedAtToPassages1786725907205';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD "deleted_at" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP COLUMN "deleted_at"`,
    );
  }
}
