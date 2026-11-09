import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1786871077884 implements MigrationInterface {
  name = 'Init1786871077884';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."tests" ADD "difficulty" character varying(20) NOT NULL DEFAULT 'medium'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."tests" DROP COLUMN "difficulty"`,
    );
  }
}
