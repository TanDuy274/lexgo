import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export const KB_KINDS = ['grammar', 'strategy', 'vocabulary', 'tip'] as const;
export type KbKind = (typeof KB_KINDS)[number];
export const KB_STATUSES = ['draft', 'published'] as const;
export type KbStatus = (typeof KB_STATUSES)[number];

/**
 * Một mục tri thức cho RAG (giải thích câu hỏi, AI Coach). Chỉ mục "published" được tìm kiếm.
 * Vector tạo từ tiêu đề + nội dung + ví dụ + từ khóa (ai-svc /rag/embed), ghi lại model đã dùng.
 */
@Entity('knowledge_bases')
@Index('UQ_knowledge_bases_slug', ['slug'], {
  unique: true,
  where: 'slug IS NOT NULL',
})
export class KnowledgeBase {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Khóa ổn định cho seed (chạy lại không tạo trùng); mục tạo tay có thể để trống */
  @Column({ type: 'varchar', length: 120, nullable: true })
  slug: string | null;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'varchar', length: 20, default: 'grammar' })
  kind: KbKind;

  /** Part áp dụng (1–7); rỗng = chung */
  @Column({ type: 'smallint', array: true, default: '{}' })
  parts: number[];

  /** Mã chủ đề ngữ pháp trong danh mục (grammar_topics.code) */
  @Column({
    name: 'grammar_topic_code',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  grammarTopicCode: string | null;

  /** Mã dạng câu trong danh mục (question_formats.code) */
  @Column({ name: 'format_code', type: 'varchar', length: 50, nullable: true })
  formatCode: string | null;

  /** Nội dung chính (Markdown giới hạn) */
  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'text', nullable: true })
  examples: string | null;

  /** Từ khóa ngăn bằng dấu phẩy (giúp tìm kiếm, nhất là từ khóa tiếng Anh) */
  @Column({ type: 'text', nullable: true })
  keywords: string | null;

  @Column({ type: 'varchar', length: 20, default: 'draft' })
  status: KbStatus;

  @Column({
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- TypeORM chưa có kiểu 'vector' (pgvector)
    type: 'vector' as any,
    length: 1536,
    nullable: true,
    select: false,
  })
  embedding: string;

  @Column({
    name: 'embedding_model',
    type: 'varchar',
    length: 60,
    nullable: true,
  })
  embeddingModel: string | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
