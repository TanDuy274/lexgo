import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FR-18: giải thích AI theo lựa chọn sai của học viên ("vì sao bạn chọn B là sai").
 * Cache theo nhãn: { "B": "…" }, mỗi cặp (câu, lựa chọn) chỉ gọi LLM một lần; xóa cùng `ai_explanation`
 * khi nội dung câu đổi.
 */
export class QuestionAiChoiceExplanations1790660000000 implements MigrationInterface {
  name = 'QuestionAiChoiceExplanations1790660000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD COLUMN "ai_choice_explanations" jsonb NOT NULL DEFAULT '{}'`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "ai_choice_explanations"`,
    );
  }
}
