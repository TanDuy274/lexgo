import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lưu kèm dữ liệu câu hỏi lúc chấm (lấy từ content-svc POST /internal/grading) để báo cáo bài làm và
 * dashboard chỉ đọc bảng của practice-svc, không join sang schema content_svc.
 * Dòng cũ điền bằng: npm run backfill:answer-facts
 */
export class AddQuestionFactsToAttemptAnswers1791132366626 implements MigrationInterface {
  name = 'AddQuestionFactsToAttemptAnswers1791132366626';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers"
         ADD "part_number" smallint,
         ADD "skill" character varying(10),
         ADD "grammar_topic_ids" integer array NOT NULL DEFAULT '{}',
         ADD "vocab_topic_id" integer,
         ADD "pool" character varying(10)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "practice_svc"."attempt_answers"
         DROP COLUMN "pool",
         DROP COLUMN "vocab_topic_id",
         DROP COLUMN "grammar_topic_ids",
         DROP COLUMN "skill",
         DROP COLUMN "part_number"`,
    );
  }
}
