import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { LearningPathModule } from './learning-path-module.entity';

// Lộ trình hiện tại của học viên: lọc user_id + status
@Index('IDX_learning_paths_user_status', ['userId', 'status'])
@Entity('learning_paths', { schema: 'practice_svc' })
export class LearningPath {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'goal_id', type: 'uuid' })
  goalId!: string;

  @Column({
    type: 'enum',
    enum: ['active', 'completed', 'abandoned'],
    default: 'active',
  })
  status!: string;

  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate!: Date;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate!: Date;

  @Column({ name: 'ai_model_version', length: 50, nullable: true })
  aiModelVersion!: string;

  // Lý do lập lộ trình này (hiện trên Journey), vd. "Hoàn thành chặng Mệnh đề quan hệ".
  @Column({ name: 'plan_reason', type: 'text', nullable: true })
  planReason!: string | null;

  // Mục tiêu đang theo (plan_meta của C3), để lập lại lộ trình mà không cần gọi user-svc.
  @Column({ name: 'target_score', type: 'int', nullable: true })
  targetScore!: number | null;

  @Column({ name: 'target_date', type: 'date', nullable: true })
  targetDate!: string | null;

  @Column({ name: 'daily_minutes', type: 'int', nullable: true })
  dailyMinutes!: number | null;

  @OneToMany(() => LearningPathModule, (module) => module.learningPath, {
    cascade: true,
  })
  modules!: LearningPathModule[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
