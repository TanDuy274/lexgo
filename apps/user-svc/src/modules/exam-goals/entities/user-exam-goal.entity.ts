import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('user_exam_goals', { schema: 'user_svc' })
export class UserExamGoal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user!: User;

  // Cross-schema reference
  @Column({ name: 'exam_id' })
  examId!: number;

  @Column({ name: 'target_score', nullable: true })
  targetScore!: string;

  @Column({ name: 'current_level', nullable: true })
  currentLevel!: string;

  @Column({ name: 'target_date', type: 'date', nullable: true })
  targetDate!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
