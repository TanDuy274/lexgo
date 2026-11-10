import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dọn cột chưa từng ghi (rà soát 09/11/2026, đều rỗng):
 * - `attempts.learning_path_task_id`: tiến độ task lộ trình tính theo chiều năng lực (C4) và
 *   `recommendationId` lúc nộp, không gắn bài làm với task.
 * - `learning_paths.ai_prompt_reference`: lý do / bối cảnh lập lộ trình lưu ở `plan_reason` + các cột mục tiêu.
 */
export class DropUnusedPathColumns1791300000000 implements MigrationInterface {
  name = 'DropUnusedPathColumns1791300000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "practice_svc"."attempts" DROP COLUMN IF EXISTS "learning_path_task_id"`,
    );
    await q.query(
      `ALTER TABLE "practice_svc"."learning_paths" DROP COLUMN IF EXISTS "ai_prompt_reference"`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "practice_svc"."learning_paths" ADD COLUMN "ai_prompt_reference" text`,
    );
    await q.query(
      `ALTER TABLE "practice_svc"."attempts" ADD COLUMN "learning_path_task_id" uuid`,
    );
  }
}
