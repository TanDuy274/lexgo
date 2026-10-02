import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ghi công ảnh lấy từ kho ảnh (Unsplash, Part 1): tên tác giả + link hồ sơ + link ảnh. Điều khoản
 * Unsplash API bắt buộc hiện ghi công khi hiển thị ảnh (docs/api-contracts/ai-generation.md).
 */
export class AddQuestionImageCredit1790570000000 implements MigrationInterface {
  name = 'AddQuestionImageCredit1790570000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" ADD "image_credit" jsonb`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."questions" DROP COLUMN "image_credit"`,
    );
  }
}
