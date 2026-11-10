import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToMany,
  JoinTable,
  Check,
  Index,
} from 'typeorm';
import { Vocabulary } from './vocabulary.entity';

export const SET_STATUSES = ['draft', 'published'] as const;
export type VocabSetStatus = (typeof SET_STATUSES)[number];

@Entity('vocabulary_sets', { schema: 'content_svc' })
@Index('IDX_vocabulary_sets_source_test', ['sourceTestId'])
@Check(
  'CHK_vocabulary_sets_status',
  `((status)::text = ANY (ARRAY[('draft'::character varying)::text, ('published'::character varying)::text]))`,
)
export class VocabularySet {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  /** NULL = bộ của hệ thống (mọi học viên thấy); có giá trị = bộ cá nhân của học viên đó */
  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  /** Bộ hệ thống: học viên chỉ thấy bộ `published`. Bộ cá nhân luôn `published`. */
  @Column({ type: 'varchar', length: 20, default: 'published' })
  status!: VocabSetStatus;

  /** Nhóm hiển thị (vd. "Theo đề luyện", "TOEIC theo chủ đề"); NULL = chưa nhóm */
  @Column({ name: 'group_name', type: 'varchar', length: 100, nullable: true })
  groupName!: string | null;

  @Column({ length: 10, default: 'en' })
  language!: string;

  /** Cấp độ theo ngôn ngữ: CEFR (A1–C2), HSK (1–6), JLPT (N5–N1) */
  @Column({ type: 'varchar', length: 10, nullable: true })
  level!: string | null;

  /** Đề luyện mà bộ lấy từ (gợi ý học sau khi làm đề); NULL = bộ theo chủ đề */
  @Column({ name: 'source_test_id', type: 'uuid', nullable: true })
  sourceTestId!: string | null;

  /** Thứ tự trong nhóm (nhỏ trước) */
  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder!: number;

  @ManyToMany(() => Vocabulary)
  @JoinTable({
    name: 'vocabulary_set_items',
    joinColumn: { name: 'set_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'vocabulary_id', referencedColumnName: 'id' },
  })
  vocabularies!: Vocabulary[];
}
