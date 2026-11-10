import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  OneToMany,
} from 'typeorm';
import { TestQuestion } from './test-question.entity';
import { TestPassage } from './test-passage.entity';

/**
 * Đề thi (Test).
 *
 * - type: full_test | mini_test | part_practice (khớp với schema DB v4)
 * - Quan hệ với Question qua pivot entity TestQuestion (giữ thêm order_no).
 * - totalQuestions: tự cập nhật trong service sau mỗi addQuestions/removeQuestions.
 */
@Entity('tests', { schema: 'content_svc' })
export class Test {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Cross-schema reference tới exams (không có FK vật lý xuyên schema) */
  @Column({ name: 'exam_id' })
  examId!: number;

  @Column({ length: 255 })
  title!: string;

  /** Loại đề thi — full_test | mini_test | part_practice */
  @Column({ length: 20 })
  type!: string;

  /** Kỹ năng: listening | reading | mixed */
  @Column({ name: 'skill', type: 'varchar', length: 20, nullable: true })
  skill!: string;

  @Column({ name: 'total_questions', nullable: true })
  totalQuestions!: number;

  @Column({ name: 'duration_minutes', nullable: true })
  durationMinutes!: number;

  /** Khung đề (Mini / tùy chỉnh / luyện Part); null với Full test → khung chuẩn */
  @Column({ type: 'jsonb', nullable: true })
  blueprint!: {
    parts: Record<string, { questions?: number; groups?: number }>;
  } | null;

  @Column({ name: 'is_ai_generated', default: false })
  isAiGenerated!: boolean;

  @Column({
    name: 'difficulty',
    type: 'varchar',
    length: 20,
    default: 'medium',
  })
  difficulty!: string;

  @Column({
    type: 'enum',
    enum: ['draft', 'published', 'archived', 'processing'],
    default: 'draft',
  })
  status!: string;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt!: Date;

  /** Liên kết tới pivot entity chứa cả thứ tự câu hỏi */
  @OneToMany(() => TestQuestion, (tq) => tq.test, {
    cascade: true,
    eager: false,
  })
  testQuestions!: TestQuestion[];

  @OneToMany(() => TestPassage, (tp) => tp.test, {
    cascade: true,
    eager: false,
  })
  testPassages!: TestPassage[];
}
