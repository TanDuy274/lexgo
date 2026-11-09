import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDailyGoalConfig1790178431656 implements MigrationInterface {
  name = 'AddDailyGoalConfig1790178431656';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" ADD "daily_goal_config" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_svc"."user_exam_goals" DROP COLUMN "daily_goal_config"`,
    );
  }
}
