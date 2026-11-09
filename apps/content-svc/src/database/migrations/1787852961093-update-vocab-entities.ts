import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateVocabEntities1787852961093 implements MigrationInterface {
  name = 'UpdateVocabEntities1787852961093';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP COLUMN "difficulty"`,
    );
    await queryRunner.query(
      `CREATE TYPE "content_svc"."vocabulary_difficulty_enum" AS ENUM('easy', 'medium', 'hard')`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" ADD "difficulty" "content_svc"."vocabulary_difficulty_enum" NOT NULL DEFAULT 'medium'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" DROP COLUMN "difficulty"`,
    );
    await queryRunner.query(
      `DROP TYPE "content_svc"."vocabulary_difficulty_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" ADD "difficulty" character varying(20)`,
    );
  }
}
