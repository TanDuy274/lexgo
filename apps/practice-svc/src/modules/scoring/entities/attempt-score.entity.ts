import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Attempt } from '../../attempts/entities/attempt.entity';

@Entity('attempt_scores', { schema: 'practice_svc' })
export class AttemptScore {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Attempt)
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
