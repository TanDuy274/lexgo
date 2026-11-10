import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1790175364945 implements MigrationInterface {
  name = 'Init1790175364945';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "purpose" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "recent_score" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "daily_minutes" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "study_days" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "focus_skills" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "time_slot" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "time_slot"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "focus_skills"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "study_days"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "daily_minutes"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "recent_score"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "purpose"`,
    );
  }
}
