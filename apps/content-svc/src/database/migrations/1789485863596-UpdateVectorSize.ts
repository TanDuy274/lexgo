import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateVectorSize1789485863596 implements MigrationInterface {
  name = 'UpdateVectorSize1789485863596';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."knowledge_bases" DROP COLUMN "embedding"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."knowledge_bases" ADD "embedding" vector(1536)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."knowledge_bases" DROP COLUMN "embedding"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."knowledge_bases" ADD "embedding" vector(768)`,
    );
  }
}
