import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Thêm cột order_no vào bảng test_questions để lưu thứ tự câu hỏi trong đề thi.
 * Thứ tự được dùng bởi practice_svc khi hiển thị câu hỏi theo đúng trình tự đề thi.
 */
export class AddOrderNoToTestQuestions1787148700000 implements MigrationInterface {
  name = 'AddOrderNoToTestQuestions1787148700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE content_svc.test_questions
      ADD COLUMN IF NOT EXISTS order_no INT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE content_svc.test_questions
      DROP COLUMN IF EXISTS order_no
    `);
  }
}
