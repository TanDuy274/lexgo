import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { LearningPathModule } from './learning-path-module.entity';
import { numericTransformer } from '../../../common/transformers/numeric.transformer';

@Entity('learning_path_tasks', { schema: 'practice_svc' })
export class LearningPathTask {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_learning_path_tasks_module')
  @Column({ name: 'module_id', type: 'uuid' })
  moduleId!: string;

  @ManyToOne(() => LearningPathModule, (module) => module.tasks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'module_id' })
  module!: LearningPathModule;

  @Column({ name: 'order_index', type: 'int' })
  orderIndex!: number;

  @Column({
    name: 'task_type',
    type: 'enum',
    enum: [
      'lesson',
      'mini_test',
      'full_test',
      'vocab_practice',
      'targeted_practice',
      'dictation',
    ],
  })
  taskType!: string;

  // Polymorphic reference to content-svc. null với targeted_practice (luyện theo chiều năng lực).
  @Column({ name: 'reference_id', type: 'uuid', nullable: true })
  referenceId!: string | null;

  // ── targeted_practice: luyện 1 chiều năng lực tới mục tiêu mastery (docs/api-contracts/adaptive-path.md C3) ──
  @Column({
    name: 'dimension_type',
    type: 'varchar',
    length: 20,
    nullable: true,
  })
  dimensionType!: string | null; // part | grammar_topic

  @Column({ name: 'dimension_id', type: 'int', nullable: true })
  dimensionId!: number | null;

  @Column({
    name: 'dimension_name',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  dimensionName!: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  difficulty!: string | null; // easy | medium | hard

  @Column({ name: 'n_questions', type: 'int', nullable: true })
  nQuestions!: number | null;

  @Column({
    name: 'baseline_mastery_pct',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  baselineMasteryPct!: number | null;

  @Column({
    name: 'target_mastery_pct',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  targetMasteryPct!: number | null;

  // Số lượt luyện đúng chiều (scope = targeted, ≥ 5 câu) chưa đạt mục tiêu; đủ 3 lượt thì đóng task.
  @Column({ name: 'attempts_count', type: 'int', default: 0 })
  attemptsCount!: number;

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

  @Column({
    name: 'score_achieved',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: numericTransformer,
  })
  scoreAchieved!: number | null;
}
