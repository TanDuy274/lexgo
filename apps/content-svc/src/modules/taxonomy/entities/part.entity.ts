import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Exam } from './exam.entity';

@Entity('parts', { schema: 'content_svc' })
@Unique(['exam', 'code'])
export class Part {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Exam)
  @JoinColumn({ name: 'exam_id' })
  exam!: Exam;

  @Column({ length: 20 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  @Column({ length: 20 })
  skill!: string;

  @Column({ name: 'standard_question_count', type: 'int', nullable: true })
  standardQuestionCount?: number | null;

  @Column({ name: 'direction_audio_url', type: 'text', nullable: true })
  directionAudioUrl!: string;

  @Column({ name: 'direction_text', type: 'text', nullable: true })
  directionText!: string;

  @Column({ name: 'example_image_url', type: 'text', nullable: true })
  exampleImageUrl?: string;

  @Column({ name: 'example_explanation', type: 'text', nullable: true })
  exampleExplanation?: string;
}
