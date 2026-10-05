import { MigrationInterface, QueryRunner } from 'typeorm';

/** Task `dictation` (nghe chép) trong chặng nghe của lộ trình — docs/api-contracts/adaptive-path.md */
export class AddDictationTaskType1791213095808 implements MigrationInterface {
  name = 'AddDictationTaskType1791213095808';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "practice_svc"."learning_path_tasks_task_type_enum" ADD VALUE IF NOT EXISTS 'dictation'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Postgres không xóa được 1 giá trị enum: bỏ các task dictation rồi dựng lại kiểu enum không có giá trị đó
    await queryRunner.query(
      `DELETE FROM "practice_svc"."learning_path_tasks" WHERE "task_type" = 'dictation'`,
    );
    await queryRunner.query(
      `ALTER TYPE "practice_svc"."learning_path_tasks_task_type_enum" RENAME TO "learning_path_tasks_task_type_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "practice_svc"."learning_path_tasks_task_type_enum" AS ENUM('lesson', 'mini_test', 'full_test', 'vocab_practice', 'targeted_practice')`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."learning_path_tasks" ALTER COLUMN "task_type" TYPE "practice_svc"."learning_path_tasks_task_type_enum" USING "task_type"::text::"practice_svc"."learning_path_tasks_task_type_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "practice_svc"."learning_path_tasks_task_type_enum_old"`,
    );
  }
}
