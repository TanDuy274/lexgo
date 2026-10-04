import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Một câu có thể gắn nhiều chủ đề từ vựng: lưu đủ danh sách (content-svc POST /internal/grading
 * `vocabTopicIds`) thay cho một chủ đề. Giá trị cũ giữ làm phần tử đầu; chạy lại
 * npm run backfill:answer-facts -- --all để điền đủ.
 */
export class VocabTopicIdsOnAttemptAnswers1791132733296 implements MigrationInterface {
  name = 'VocabTopicIdsOnAttemptAnswers1791132733296';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers" ADD "vocab_topic_ids" integer array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `UPDATE "practice_svc"."attempt_answers" SET "vocab_topic_ids" = ARRAY["vocab_topic_id"] WHERE "vocab_topic_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers" DROP COLUMN "vocab_topic_id"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers" ADD "vocab_topic_id" integer`,
    );
    await queryRunner.query(
      `UPDATE "practice_svc"."attempt_answers" SET "vocab_topic_id" = "vocab_topic_ids"[1]`,
    );
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers" DROP COLUMN "vocab_topic_ids"`,
    );
  }
}
