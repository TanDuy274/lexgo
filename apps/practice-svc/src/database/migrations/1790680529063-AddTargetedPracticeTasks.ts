import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTargetedPracticeTasks1790680529063 implements MigrationInterface {
  name = 'AddTargetedPracticeTasks1790680529063';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" ADD "plan_reason" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" ADD "target_score" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" ADD "target_date" date`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" ADD "daily_minutes" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "dimension_type" character varying(20)`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "dimension_id" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "dimension_name" character varying(200)`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "difficulty" character varying(10)`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "n_questions" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "baseline_mastery_pct" numeric(5,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "target_mastery_pct" numeric(5,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD "attempts_count" integer NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `ALTER TYPE "practice_svc"."learning_path_tasks_task_type_enum" ADD VALUE 'targeted_practice'`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ALTER COLUMN "reference_id" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ALTER COLUMN "reference_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."learning_path_tasks_task_type_enum_old" AS ENUM('lesson', 'mini_test', 'full_test', 'vocab_practice')`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ALTER COLUMN "task_type" TYPE "practice_svc"."learning_path_tasks_task_type_enum_old" USING "task_type"::"text"::"practice_svc"."learning_path_tasks_task_type_enum_old"`,
    );
    await queryRunner.query(
      `DROP TYPE "practice_svc"."learning_path_tasks_task_type_enum"`,
    );
    await queryRunner.query(
      `ALTER TYPE "practice_svc"."learning_path_tasks_task_type_enum_old" RENAME TO "learning_path_tasks_task_type_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "attempts_count"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "target_mastery_pct"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "baseline_mastery_pct"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "n_questions"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "difficulty"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "dimension_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "dimension_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP COLUMN "dimension_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" DROP COLUMN "daily_minutes"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" DROP COLUMN "target_date"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" DROP COLUMN "target_score"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_paths" DROP COLUMN "plan_reason"`,
    );
  }
}
