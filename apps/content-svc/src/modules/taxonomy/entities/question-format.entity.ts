import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Part } from './part.entity';

@Entity('question_formats', { schema: 'content_svc' })
export class QuestionFormat {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Part)
  @JoinColumn({ name: 'part_id' })
  part!: Part;

  @Column({ unique: true, length: 50 })
  code!: string;

  @Column({ length: 150 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;
}
