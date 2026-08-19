import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { LearningPathModule } from './learning-path-module.entity';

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

  @Column({ name: 'ai_prompt_reference', type: 'text', nullable: true })
  aiPromptReference!: string;

  @Column({ name: 'ai_model_version', length: 50, nullable: true })
  aiModelVersion!: string;

  @OneToMany(() => LearningPathModule, (module) => module.learningPath, { cascade: true })
  modules!: LearningPathModule[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
