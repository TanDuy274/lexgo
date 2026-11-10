import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

// Lịch sử, dashboard, streak đều lọc theo học viên và sắp theo lúc nộp
@Index('IDX_attempts_user_submitted', ['userId', 'submittedAt'])
@Entity('attempts', { schema: 'practice_svc' })
export class Attempt {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Cross-schema references
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'test_id', type: 'uuid' })
  testId!: string;

  @Column({ length: 20 })
  mode!: string;

  @Column({ length: 100, nullable: true })
  scope!: string;

  @Column({ name: 'time_limit_seconds', nullable: true })
  timeLimitSeconds!: number;

  // Cột DB có DEFAULT now(), nhưng dùng @Column (không phải @CreateDateColumn) để service có
  // thể tự tính và gán giá trị thật (submittedAt - totalTimeSpent) — @CreateDateColumn luôn
  // ép giá trị = thời điểm insert thật, bỏ qua giá trị được gán tay, nên seed back-date sẽ sai.
  @Column({ name: 'started_at', type: 'timestamp', default: () => 'now()' })
  startedAt!: Date;

  @Column({ name: 'submitted_at', type: 'timestamp', nullable: true })
  submittedAt!: Date;

  @Column({
    type: 'enum',
    enum: ['in_progress', 'submitted', 'abandoned'],
    default: 'in_progress',
  })
  status!: string;
}
