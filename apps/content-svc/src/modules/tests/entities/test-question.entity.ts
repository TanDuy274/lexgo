import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Test } from './test.entity';
import { Question } from '../../questions/entities/question.entity';

/**
 * Pivot entity cho quan hệ nhiều-nhiều Test ↔ Question.
 * Lưu thêm order_no để xác định thứ tự câu hỏi trong đề thi.
 * practice_svc dùng order_no khi hiển thị bài làm theo đúng trình tự.
 */
@Entity('test_questions', { schema: 'content_svc' })
export class TestQuestion {
  @PrimaryColumn({ name: 'test_id', type: 'uuid' })
  testId!: string;

  @PrimaryColumn({ name: 'question_id', type: 'uuid' })
  questionId!: string;

  /** Thứ tự xuất hiện của câu hỏi trong đề thi (bắt đầu từ 1) */
  @Column({ name: 'order_no', nullable: true })
  orderNo?: number;

  @ManyToOne(() => Test, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'test_id' })
  test!: Test;

  @ManyToOne(() => Question)
  @JoinColumn({ name: 'question_id' })
  question!: Question;
}
