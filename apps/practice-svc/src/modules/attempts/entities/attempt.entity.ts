import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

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

  @Column({ name: 'learning_path_task_id', type: 'uuid', nullable: true })
  learningPathTaskId!: string;

  @Column({ name: 'time_limit_seconds', nullable: true })
  timeLimitSeconds!: number;

  @CreateDateColumn({ name: 'started_at' })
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
