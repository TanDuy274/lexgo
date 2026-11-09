import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateVocabularyDifficultyEnum1789562601101 implements MigrationInterface {
  name = 'UpdateVocabularyDifficultyEnum1789562601101';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" ALTER COLUMN "difficulty" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" ALTER COLUMN "difficulty" TYPE character varying(20) USING "difficulty"::text`,
    );
    await queryRunner.query(
      `ALTER TABLE "content_svc"."vocabulary" ALTER COLUMN "difficulty" SET DEFAULT 'B1'`,
    );
    await queryRunner.query(
      `DROP TYPE "content_svc"."vocabulary_difficulty_enum"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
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
}
