import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { VocabTopic } from '../../taxonomy/entities/vocab-topic.entity';

export type RelatedWord = {
  word: string;
  partOfSpeech?: string | null;
  meaningVi?: string;
};
export type Collocation = { phrase: string; meaningVi?: string };

@Entity('vocabulary', { schema: 'content_svc' })
export class Vocabulary {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 100 })
  word!: string;

  @Column({ length: 10, default: 'en' })
  language!: string;

  @Column({ name: 'part_of_speech', length: 20, nullable: true })
  partOfSpeech!: string;

  @Column({ length: 100, nullable: true })
  pronunciation!: string;

  /** Phiên âm theo giọng: { us, uk } (tiếng Anh). `pronunciation` = phiên âm chính (giọng Mỹ). */
  @Column({
    name: 'pronunciation_variants',
    type: 'jsonb',
    default: () => "'{}'",
  })
  pronunciationVariants!: Record<string, string>;

  @Column({ name: 'audio_url', type: 'text', nullable: true })
  audioUrl!: string;

  /** Giọng đọc theo accent: { us, uk } (tiếng Anh), { cn } / { jp }. `audioUrl` = giọng chính. */
  @Column({ name: 'audio_variants', type: 'jsonb', default: () => "'{}'" })
  audioVariants!: Record<string, string>;

  @Column({ name: 'meaning_vi', type: 'text', nullable: true })
  meaningVi!: string;

  @Column({ name: 'meaning_en', type: 'text', nullable: true })
  meaningEn!: string;

  @Column({ name: 'example_sentence', type: 'text', nullable: true })
  exampleSentence!: string;

  @Column({ name: 'example_translation', type: 'text', nullable: true })
  exampleTranslation!: string | null;

  /** Họ từ: cùng gốc, khác từ loại (carry → carrier, carriage) */
  @Column({ name: 'word_family', type: 'jsonb', default: () => "'[]'" })
  wordFamily!: RelatedWord[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  synonyms!: RelatedWord[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  antonyms!: RelatedWord[];

  /** Cụm hay đi kèm trong TOEIC (carry out, a heavy box) */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  collocations!: Collocation[];

  @ManyToOne(() => VocabTopic, { nullable: true })
  @JoinColumn({ name: 'topic_id' })
  topic!: VocabTopic | null;

  /** Cấp độ CEFR (A1–C2) */
  @Column({
    type: 'varchar',
    length: 20,
    default: 'B1',
  })
  difficulty!: string;

  /**
   * Từ cá nhân của học viên (lưu nhanh khi xem lại bài): chỉ chủ sở hữu thấy, không vào kho chung,
   * không qua duyệt. NULL = từ của kho chung do admin / content manager quản lý.
   */
  @Index()
  @Column({ name: 'owner_id', type: 'uuid', nullable: true })
  ownerId!: string | null;

  @Column({ name: 'is_ai_generated', default: false })
  isAiGenerated!: boolean;

  @Column({
    name: 'review_status',
    type: 'enum',
    enum: ['pending', 'approved', 'rejected'],
    default: 'approved',
  })
  reviewStatus!: string;

  // Không đọc mặc định: chuỗi 1536 số, không màn nào dùng (giảm payload danh sách / bộ từ)
  @Column({
    type: 'vector' as any,
    length: 1536,
    nullable: true,
    select: false,
  })
  embedding!: string; // lưu dạng chuỗi "[0.1,0.2,...]", parse/serialize thủ công khi đọc/ghi

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt!: Date;
}
