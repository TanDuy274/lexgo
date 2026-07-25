import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('question_types', { schema: 'content_svc' })
export class QuestionType {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true, length: 30 })
  code!: string;

  @Column({ length: 100 })
  name!: string;
}
