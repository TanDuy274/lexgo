import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { LearningPath } from './learning-path.entity';
import { LearningPathTask } from './learning-path-task.entity';

@Entity('learning_path_modules', { schema: 'practice_svc' })
export class LearningPathModule {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_learning_path_modules_path')
  @Column({ name: 'path_id', type: 'uuid' })
  pathId!: string;

  @ManyToOne(() => LearningPath, (path) => path.modules, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'path_id' })
  learningPath!: LearningPath;

  @Column({ name: 'order_index', type: 'int' })
  orderIndex!: number;

  @Column({ length: 255 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ name: 'focus_tags', type: 'jsonb', nullable: true })
  focusTags!: any;

  @Column({
    type: 'enum',
    enum: ['locked', 'in_progress', 'completed'],
    default: 'locked',
  })
  status!: string;

  @OneToMany(() => LearningPathTask, (task) => task.module, { cascade: true })
  tasks!: LearningPathTask[];
}
