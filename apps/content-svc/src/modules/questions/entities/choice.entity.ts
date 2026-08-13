import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Question } from './question.entity';

@Entity('choices', { schema: 'content_svc' })
export class Choice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Question, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'question_id' })
  question!: Question;

  @Column({ length: 1 })
  label!: string;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'text', nullable: true })
  translation!: string;

  @Column({ name: 'is_correct', default: false })
  isCorrect!: boolean;
}
