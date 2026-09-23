import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('user_exam_goals', { schema: 'user_svc' })
@Unique(['user', 'examId'])
export class UserExamGoal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => User, { nullable: false })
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

  @Column({ name: 'purpose', nullable: true })
  purpose!: string;

  @Column({ name: 'recent_score', nullable: true })
  recentScore!: string;

  @Column({ name: 'daily_minutes', type: 'int', nullable: true })
  dailyMinutes!: number;

  @Column({ name: 'study_days', type: 'jsonb', nullable: true })
  studyDays!: string[];

  @Column({ name: 'focus_skills', type: 'jsonb', nullable: true })
  focusSkills!: string[];

  @Column({ name: 'time_slot', nullable: true })
  timeSlot!: string;

  @Column({ name: 'daily_goal_config', type: 'jsonb', nullable: true })
  dailyGoalConfig!: any;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
