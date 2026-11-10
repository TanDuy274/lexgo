import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AttemptAnswer } from './attempt-answer.entity';

@Entity('attempt_answer_gradings', { schema: 'practice_svc' })
export class AttemptAnswerGrading {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_attempt_answer_gradings_answer')
  @ManyToOne(() => AttemptAnswer, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'attempt_answer_id' })
  attemptAnswer!: AttemptAnswer;

  @Column({ name: 'grader_type', type: 'enum', enum: ['ai', 'human'] })
  graderType!: string;

  @Column({ name: 'grader_id', type: 'uuid', nullable: true })
  graderId!: string;

  @Column({
    name: 'raw_score',
    type: 'numeric',
    precision: 4,
    scale: 2,
    nullable: true,
  })
  rawScore!: number;

  @Column({
    name: 'max_raw_score',
    type: 'numeric',
    precision: 4,
    scale: 2,
    nullable: true,
  })
  maxRawScore!: number;

  @Column({ name: 'criteria_scores', type: 'jsonb', nullable: true })
  criteriaScores: any;

  @Column({ type: 'text', nullable: true })
  feedback!: string;

  @CreateDateColumn({ name: 'graded_at' })
  gradedAt!: Date;
}
