import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Check,
} from 'typeorm';
import { Question } from '../../questions/entities/question.entity';
import { Passage } from '../../questions/entities/passage.entity';

/** Một câu (đơn vị nghe chép) trong audio: mốc thời gian + lời + bản dịch */
export type DictationSegment = {
  /** Giây, tính từ đầu file audio */
  start: number;
  end: number;
  text: string;
  translation: string | null;
  /** Người nói ở Part 3/4 (vd "W", "Man") */
  speaker?: string | null;
  /** Nhãn phương án Part 1/2 ("A"…"D"), "Q" là câu hỏi Part 2 */
  label?: string | null;
};

/**
 * Bài nghe chép dựng sẵn từ audio của một câu lẻ (Part 1/2) hoặc một đoạn hội thoại / bài nói
 * (Part 3/4): audio được tách thành từng câu theo khoảng lặng rồi khớp với transcript.
 * Script ai-svc `scripts/build_dictation.py` tính và ghi vào đây; `audio_url` là audio lúc dựng,
 * audio câu hỏi đổi thì dựng lại.
 */
@Entity('dictation_tracks', { schema: 'content_svc' })
@Check(
  'CHK_dictation_tracks_one_source',
  '((question_id IS NULL) <> (passage_id IS NULL))',
)
export class DictationTrack {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'question_id', type: 'uuid', nullable: true, unique: true })
  questionId!: string | null;

  @ManyToOne(() => Question, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'question_id',
    foreignKeyConstraintName: 'FK_dictation_tracks_question',
  })
  question!: Question | null;

  @Column({ name: 'passage_id', type: 'uuid', nullable: true, unique: true })
  passageId!: string | null;

  @ManyToOne(() => Passage, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'passage_id',
    foreignKeyConstraintName: 'FK_dictation_tracks_passage',
  })
  passage!: Passage | null;

  @Column({ name: 'part_id', type: 'integer' })
  partId!: number;

  @Column({ name: 'audio_url', type: 'text' })
  audioUrl!: string;

  /** Độ dài audio (giây) */
  @Column({ type: 'real' })
  duration!: number;

  @Column({ type: 'jsonb' })
  segments!: DictationSegment[];

  /** Biên độ chuẩn hoá 0–1, mỗi giá trị 100ms — vẽ dạng sóng */
  @Column({ type: 'jsonb' })
  peaks!: number[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
