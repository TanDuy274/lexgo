import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Attempt } from './attempt.entity';

@Entity('attempt_answers', { schema: 'practice_svc' })
export class AttemptAnswer {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_attempt_answers_attempt')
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

  // Dữ liệu câu hỏi lưu kèm lúc chấm (content-svc /internal/grading), để báo cáo / dashboard không
  // phải join sang schema content_svc. Câu chưa chấm được (thiếu đáp án) thì để trống.
  @Column({ name: 'part_number', type: 'smallint', nullable: true })
  partNumber!: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  skill!: 'listening' | 'reading' | null;

  @Column({
    name: 'grammar_topic_ids',
    type: 'integer',
    array: true,
    default: () => "'{}'",
  })
  grammarTopicIds!: number[];

  @Column({
    name: 'vocab_topic_ids',
    type: 'integer',
    array: true,
    default: () => "'{}'",
  })
  vocabTopicIds!: number[];

  @Column({ type: 'varchar', length: 10, nullable: true })
  pool!: 'exam' | 'practice' | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
