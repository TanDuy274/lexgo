import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('exams', { schema: 'content_svc' })
export class Exam {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true, length: 20 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  @Column({ length: 10 })
  language!: string;

  @Column({ name: 'scoring_scale', length: 50, nullable: true })
  scoringScale!: string;
}
