import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Attempt } from '../../attempts/entities/attempt.entity';

@Entity('attempt_scores', { schema: 'practice_svc' })
@Unique(['attempt', 'skill'])
export class AttemptScore {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Attempt, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'attempt_id' })
  attempt!: Attempt;

  @Column({ length: 20 })
  skill!: string;

  @Column({ type: 'numeric', precision: 6, scale: 2, nullable: true })
  score!: number;

  @Column({
    name: 'max_score',
    type: 'numeric',
    precision: 6,
    scale: 2,
    nullable: true,
  })
  maxScore!: number;
}
