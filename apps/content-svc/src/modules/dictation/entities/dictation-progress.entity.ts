import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Check,
  Index,
  Unique,
} from 'typeorm';
import { DictationTrack } from './dictation-track.entity';

/** Kết quả một câu: tự điền đúng (Nghe chép), lật hết từ (Nghe check), xem đáp án (con mắt) */
export type DictationResult = 'correct' | 'checked' | 'revealed';

/** Tiến độ nghe chép của học viên, mỗi câu một dòng, giữ kết quả tốt nhất */
@Entity('dictation_progress', { schema: 'content_svc' })
@Unique('UQ_dictation_progress_sentence', ['userId', 'trackId', 'segmentIndex'])
@Index('IDX_dictation_progress_user', ['userId', 'updatedAt'])
@Check(
  'CHK_dictation_progress_result',
  `((result)::text = ANY (ARRAY[('correct'::character varying)::text, ('checked'::character varying)::text, ('revealed'::character varying)::text]))`,
)
export class DictationProgress {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Tham chiếu mềm sang user_svc.users */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'track_id', type: 'uuid' })
  trackId!: string;

  @ManyToOne(() => DictationTrack, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'track_id',
    foreignKeyConstraintName: 'FK_dictation_progress_track',
  })
  track!: DictationTrack;

  @Column({ name: 'segment_index', type: 'smallint' })
  segmentIndex!: number;

  @Column({ type: 'varchar', length: 10 })
  result!: DictationResult;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
