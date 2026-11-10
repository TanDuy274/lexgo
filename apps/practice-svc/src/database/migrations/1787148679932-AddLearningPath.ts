import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLearningPath1787148679932 implements MigrationInterface {
  name = 'AddLearningPath1787148679932';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."learning_paths_status_enum" AS ENUM('active', 'completed', 'abandoned')`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."learning_paths" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "goal_id" uuid NOT NULL, "status" "practice_svc"."learning_paths_status_enum" NOT NULL DEFAULT 'active', "start_date" date, "end_date" date, "ai_prompt_reference" text, "ai_model_version" character varying(50), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_2f073530d2af4a865296c06274c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."learning_path_tasks_task_type_enum" AS ENUM('lesson', 'mini_test', 'full_test', 'vocab_practice')`,
    );
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."learning_path_tasks_status_enum" AS ENUM('pending', 'in_progress', 'completed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."learning_path_tasks" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "module_id" uuid NOT NULL, "order_index" integer NOT NULL, "task_type" "practice_svc"."learning_path_tasks_task_type_enum" NOT NULL, "reference_id" uuid NOT NULL, "status" "practice_svc"."learning_path_tasks_status_enum" NOT NULL DEFAULT 'pending', "is_locked" boolean NOT NULL DEFAULT false, "estimated_duration_minutes" integer, "started_at" TIMESTAMP, "completed_at" TIMESTAMP, "score_achieved" numeric(5,2), CONSTRAINT "PK_13a814bdeb75fd1a636e7d79dcd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."learning_path_modules_status_enum" AS ENUM('locked', 'in_progress', 'completed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "practice_svc"."learning_path_modules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "path_id" uuid NOT NULL, "order_index" integer NOT NULL, "title" character varying(255) NOT NULL, "description" text, "focus_tags" jsonb, "status" "practice_svc"."learning_path_modules_status_enum" NOT NULL DEFAULT 'locked', CONSTRAINT "PK_b0a059d41c74a9f1b5a34884eff" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempts" ADD "learning_path_task_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ADD CONSTRAINT "FK_fdbc3df3044cea326610c45241b" FOREIGN KEY ("module_id") REFERENCES "practice_svc"."learning_path_modules"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_modules" ADD CONSTRAINT "FK_2090fff470a4f5649c97793c5a2" FOREIGN KEY ("path_id") REFERENCES "practice_svc"."learning_paths"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_modules" DROP CONSTRAINT "FK_2090fff470a4f5649c97793c5a2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" DROP CONSTRAINT "FK_fdbc3df3044cea326610c45241b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempts" DROP COLUMN "learning_path_task_id"`,
    );
    await queryRunner.query(
      `DROP TABLE "practice_svc"."learning_path_modules"`,
    );
    await queryRunner.query(
      `DROP TYPE "practice_svc"."learning_path_modules_status_enum"`,
    );
    await queryRunner.query(`DROP TABLE "practice_svc"."learning_path_tasks"`);
    await queryRunner.query(
      `DROP TYPE "practice_svc"."learning_path_tasks_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "practice_svc"."learning_path_tasks_task_type_enum"`,
    );
    await queryRunner.query(`DROP TABLE "practice_svc"."learning_paths"`);
    await queryRunner.query(
      `DROP TYPE "practice_svc"."learning_paths_status_enum"`,
    );
  }
}
