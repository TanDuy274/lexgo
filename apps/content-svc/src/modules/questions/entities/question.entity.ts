import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  ManyToMany,
  JoinTable,
} from 'typeorm';
import { Part } from '../../taxonomy/entities/part.entity';
import { QuestionType } from '../../taxonomy/entities/question-type.entity';
import { Passage } from './passage.entity';
import { GrammarTopic } from '../../taxonomy/entities/grammar-topic.entity';
import { VocabTopic } from '../../taxonomy/entities/vocab-topic.entity';
import { QuestionFormat } from '../../taxonomy/entities/question-format.entity';
import { Vocabulary } from '../../vocabulary/entities/vocabulary.entity';
import { Choice } from './choice.entity';
import { OneToMany } from 'typeorm';

/** Ghi công ảnh lấy từ kho ảnh, theo điều khoản Unsplash API (tác giả + link hồ sơ + link ảnh, có utm) */
export type ImageCredit = {
  provider: 'unsplash';
  name: string;
  profileUrl: string;
  sourceUrl: string;
};

@Entity('questions', { schema: 'content_svc' })
export class Question {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @OneToMany(() => Choice, (choice) => choice.question)
  choices!: Choice[];

  @ManyToOne(() => Passage, { nullable: true })
  @JoinColumn({ name: 'passage_id' })
  passage!: Passage | null;

  /** Thứ tự câu trong nhóm (1, 2, …); null với câu lẻ */
  @Column({ name: 'group_order', type: 'smallint', nullable: true })
  groupOrder!: number | null;

  @ManyToOne(() => Part)
  @JoinColumn({ name: 'part_id' })
  part!: Part;

  @ManyToOne(() => QuestionType)
  @JoinColumn({ name: 'question_type_id' })
  questionType!: QuestionType;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'text', nullable: true })
  translation!: string;

  @Column({ name: 'audio_url', type: 'text', nullable: true })
  audioUrl!: string | null;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl!: string;

  @Column({ length: 20, nullable: true })
  difficulty!: string;

  @Column({ type: 'text', nullable: true })
  explanation!: string;

  @Column({ name: 'ai_explanation', type: 'text', nullable: true })
  aiExplanation!: string;

  /** Giải thích AI theo lựa chọn sai của học viên, khóa = nhãn (FR-18). Cache như ai_explanation. */
  @Column({
    name: 'ai_choice_explanations',
    type: 'jsonb',
    default: () => "'{}'",
    select: false,
  })
  aiChoiceExplanations!: Record<string, string>;

  @Column({ name: 'current_version_no', default: 1 })
  currentVersionNo!: number;

  @Column({ name: 'is_ai_generated', default: false })
  isAiGenerated!: boolean;

  /** Nguồn: mock (dữ liệu mẫu dauenglish) | ai | manual | import */
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source!: 'mock' | 'ai' | 'manual' | 'import';

  /**
   * Kho: exam (đề đo năng lực) | practice (đề luyện, bài luyện điểm yếu). Một câu chỉ thuộc một kho;
   * đổi kho qua PATCH /questions/pool (tests/question-pool.ts).
   */
  @Column({ type: 'enum', enum: ['exam', 'practice'], default: 'exam' })
  pool!: 'exam' | 'practice';

  /** Chi tiết nguồn: id job AI, tên file import… */
  @Column({ name: 'source_ref', type: 'varchar', length: 120, nullable: true })
  sourceRef!: string | null;

  /** Mã hiển thị, cấp khi tạo và không dùng lại: P5-0031 (câu lẻ), P7-0012 (nhóm câu) */
  @Column({ type: 'varchar', length: 20, nullable: true, unique: true })
  code!: string | null;

  @Column({
    name: 'review_status',
    type: 'enum',
    enum: ['draft', 'pending', 'approved', 'rejected'],
    default: 'pending',
  })
  reviewStatus!: string;

  /** Lý do admin trả lại (bắt buộc khi rejected); người soạn thấy trong trình soạn */
  @Column({ name: 'review_note', type: 'text', nullable: true })
  reviewNote!: string | null;

  // Cross-schema reference to User
  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy!: string;

  /** Người tạo: người soạn tay, hoặc người yêu cầu lô khi AI sinh */
  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  /**
   * Người duyệt đã xác nhận độ khó. Bắt buộc với câu AI thuộc kho đề: độ khó là giá trị khởi đầu của
   * tham số độ khó khi tính điểm dự đoán (docs/phan_tich_sinh_bang_ai.md §2.4).
   */
  @Column({ name: 'difficulty_confirmed_by', type: 'uuid', nullable: true })
  difficultyConfirmedBy!: string | null;

  @Column({
    name: 'difficulty_confirmed_at',
    type: 'timestamp',
    nullable: true,
  })
  difficultyConfirmedAt!: Date | null;

  /** Ghi công ảnh từ kho ảnh (Unsplash): bắt buộc hiện khi hiển thị ảnh */
  @Column({ name: 'image_credit', type: 'jsonb', nullable: true })
  imageCredit!: ImageCredit | null;

  // @Column({ type: 'varchar', nullable: true }) // Using varchar temporarily for vector without full setup
  // embedding: any; // TypeORM pgvector integration needs specific setup, so treating as any/string here
  @Column({ type: 'vector' as any, length: 1536, nullable: true })
  embedding!: string; // lưu dạng chuỗi "[0.1,0.2,...]", parse/serialize thủ công khi đọc/ghi

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt!: Date;

  @ManyToMany(() => GrammarTopic)
  @JoinTable({
    name: 'question_grammar_topics',
    joinColumn: { name: 'question_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'topic_id', referencedColumnName: 'id' },
  })
  grammarTopics!: GrammarTopic[];

  @ManyToMany(() => VocabTopic)
  @JoinTable({
    name: 'question_vocab_topics',
    joinColumn: { name: 'question_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'topic_id', referencedColumnName: 'id' },
  })
  vocabTopics!: VocabTopic[];

  @ManyToMany(() => QuestionFormat)
  @JoinTable({
    name: 'question_question_formats',
    joinColumn: { name: 'question_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'format_id', referencedColumnName: 'id' },
  })
  questionFormats!: QuestionFormat[];

  @ManyToMany(() => Vocabulary)
  @JoinTable({
    name: 'question_vocabulary',
    joinColumn: { name: 'question_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'vocabulary_id', referencedColumnName: 'id' },
  })
  vocabularies!: Vocabulary[];
}
