import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Question } from './question.entity';

@Entity('question_revisions', { schema: 'content_svc' })
export class QuestionRevision {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Question)
  @JoinColumn({ name: 'question_id' })
  question!: Question;

  @Column({ name: 'version_no' })
  versionNo!: number;

  @Column({ type: 'text' })
  content!: string;

  @Column({ name: 'audio_url', type: 'text', nullable: true })
  audioUrl!: string;

  @Column({ type: 'text', nullable: true })
  explanation!: string;

  @Column({ name: 'choices_snapshot', type: 'jsonb', nullable: true })
  choicesSnapshot: any;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string;
}
