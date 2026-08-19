import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { LearningPathModule } from './learning-path-module.entity';

@Entity('learning_path_tasks', { schema: 'practice_svc' })
export class LearningPathTask {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'module_id', type: 'uuid' })
  moduleId!: string;

  @ManyToOne(() => LearningPathModule, (module) => module.tasks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'module_id' })
  module!: LearningPathModule;

  @Column({ name: 'order_index', type: 'int' })
  orderIndex!: number;

  @Column({
    name: 'task_type',
    type: 'enum',
    enum: ['lesson', 'mini_test', 'full_test', 'vocab_practice'],
  })
  taskType!: string;

  // Polymorphic reference to content-svc
  @Column({ name: 'reference_id', type: 'uuid' })
  referenceId!: string;

  @Column({
    type: 'enum',
    enum: ['pending', 'in_progress', 'completed'],
    default: 'pending',
  })
  status!: string;

  @Column({ name: 'is_locked', type: 'boolean', default: false })
  isLocked!: boolean;

  @Column({ name: 'estimated_duration_minutes', type: 'int', nullable: true })
  estimatedDurationMinutes!: number;

  @Column({ name: 'started_at', type: 'timestamp', nullable: true })
  startedAt!: Date;

  @Column({ name: 'completed_at', type: 'timestamp', nullable: true })
  completedAt!: Date;

  @Column({ name: 'score_achieved', type: 'numeric', precision: 5, scale: 2, nullable: true })
  scoreAchieved!: number;
}
