import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddScopeToAttempts1786373386259 implements MigrationInterface {
  name = 'AddScopeToAttempts1786373386259';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempts" ADD "scope" character varying(100)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempts" DROP COLUMN "scope"`,
    );
  }
}
