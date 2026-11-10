import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSkillToTest1786875643429 implements MigrationInterface {
  name = 'AddSkillToTest1786875643429';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."tests" ADD "skill" character varying(20)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."tests" DROP COLUMN "skill"`,
    );
  }
}
