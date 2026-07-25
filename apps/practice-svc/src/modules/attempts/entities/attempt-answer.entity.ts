import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Attempt } from './attempt.entity';

@Entity('attempt_answers', { schema: 'practice_svc' })
export class AttemptAnswer {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Attempt, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'attempt_id' })
  attempt!: Attempt;

  // Cross-schema reference
  @Column({ name: 'question_id', type: 'uuid' })
  questionId!: string;

  @Column({ name: 'question_revision_id', type: 'uuid', nullable: true })
  questionRevisionId!: string;

  @Column({ name: 'selected_choice_id', type: 'uuid', nullable: true })
  selectedChoiceId!: string;

  @Column({ name: 'answer_text', type: 'text', nullable: true })
  answerText!: string;

  @Column({ name: 'answer_audio_url', type: 'text', nullable: true })
  answerAudioUrl!: string;

  @Column({ name: 'is_correct', nullable: true })
  isCorrect!: boolean;

  @Column({ name: 'time_spent_seconds', nullable: true })
  timeSpentSeconds!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
