import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { DictationTrack } from './dictation-track.entity';

/** Kết quả một câu: tự điền đúng (Nghe chép), lật hết từ (Nghe check), xem đáp án (con mắt) */
export type DictationResult = 'correct' | 'checked' | 'revealed';

/** Tiến độ nghe chép của học viên, mỗi câu một dòng, giữ kết quả tốt nhất */
@Entity('dictation_progress', { schema: 'content_svc' })
export class DictationProgress {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Tham chiếu mềm sang user_svc.users */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'track_id', type: 'uuid' })
  trackId!: string;

  @ManyToOne(() => DictationTrack, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'track_id' })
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
