import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Vocabulary } from './vocabulary.entity';

@Entity('user_vocabulary_progress', { schema: 'content_svc' })
@Unique(['userId', 'vocabulary'])
export class UserVocabularyProgress {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => Vocabulary)
  @JoinColumn({ name: 'vocabulary_id' })
  vocabulary!: Vocabulary;

  @Column({
    name: 'mastery_level',
    type: 'enum',
    enum: ['new', 'learning', 'reviewing', 'mastered'],
    default: 'new',
  })
  masteryLevel!: string;

  @Column({ name: 'correct_count', default: 0 })
  correctCount!: number;

  @Column({ name: 'wrong_count', default: 0 })
  wrongCount!: number;

  @Column({ name: 'next_review_at', type: 'timestamp', nullable: true })
  nextReviewAt!: Date | null;

  @Column({ name: 'last_reviewed_at', type: 'timestamp', nullable: true })
  lastReviewedAt!: Date | null;

  @Column({ name: 'ease_factor', type: 'real', default: 2.5 })
  easeFactor!: number;

  @Column({ name: 'interval_days', type: 'int', default: 0 })
  intervalDays!: number;
}
