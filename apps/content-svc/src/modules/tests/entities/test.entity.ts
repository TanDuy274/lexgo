import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  ManyToMany,
  JoinTable,
} from 'typeorm';
import { Question } from '../../questions/entities/question.entity';

@Entity('tests', { schema: 'content_svc' })
export class Test {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Cross-schema reference
  @Column({ name: 'exam_id' })
  examId!: number;

  @Column({ length: 255 })
  title!: string;

  @Column({ length: 20 })
  type!: string;

  @Column({ name: 'total_questions', nullable: true })
  totalQuestions!: number;

  @Column({ name: 'duration_minutes', nullable: true })
  durationMinutes!: number;

  @Column({ name: 'is_ai_generated', default: false })
  isAiGenerated!: boolean;

  @Column({
    type: 'enum',
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
  })
  status!: string;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt!: Date;

  @ManyToMany(() => Question)
  @JoinTable({
    name: 'test_questions',
    joinColumn: { name: 'test_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'question_id', referencedColumnName: 'id' },
  })
  questions!: Question[];
}
