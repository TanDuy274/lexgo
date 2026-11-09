import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1788106981554 implements MigrationInterface {
  name = 'Init1788106981554';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" ADD "format" character varying(20)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."passages" DROP COLUMN "format"`,
    );
  }
}
