import { Entity, PrimaryGeneratedColumn, Column, Check } from 'typeorm';

@Entity('score_conversion_tables', { schema: 'practice_svc' })
@Check(`"raw_score_min" <= "raw_score_max"`)
export class ScoreConversionTable {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'exam_id' })
  examId!: number;

  @Column({ length: 20 })
  skill!: string;

  @Column({ name: 'raw_score_min', type: 'numeric', precision: 5, scale: 2 })
  rawScoreMin!: number;

  @Column({ name: 'raw_score_max', type: 'numeric', precision: 5, scale: 2 })
  rawScoreMax!: number;

  @Column({ name: 'scaled_score' })
  scaledScore!: number;
}
