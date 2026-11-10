import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Part } from '../../taxonomy/entities/part.entity';
import { PassageType } from '../../taxonomy/entities/passage-type.entity';

@Entity('passages', { schema: 'content_svc' })
export class Passage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Part)
  @JoinColumn({ name: 'part_id' })
  part!: Part;

  @ManyToOne(() => PassageType, { nullable: true })
  @JoinColumn({ name: 'type_id' })
  type!: PassageType | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  format!: string | null;

  @Column({ type: 'text', nullable: true })
  content!: string;

  /**
   * Các văn bản của nhóm theo thứ tự (Part 7 đôi/ba có 2–3 văn bản). Null với dữ liệu cũ:
   * khi đó toàn bộ nội dung nằm ở `content`.
   */
  @Column({ type: 'jsonb', nullable: true })
  documents!: { type: string; content: string; translation?: string }[] | null;

  /** Số người nói (Part 3: 2 hoặc 3) */
  @Column({ name: 'speaker_count', type: 'smallint', nullable: true })
  speakerCount!: number | null;

  /** Nguồn: mock (dữ liệu mẫu dauenglish) | ai | manual | import */
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source!: 'mock' | 'ai' | 'manual' | 'import';

  /** Chi tiết nguồn: id job AI, tên file import… */
  @Column({ name: 'source_ref', type: 'varchar', length: 120, nullable: true })
  sourceRef!: string | null;

  /** Mã hiển thị, cấp khi tạo và không dùng lại: P5-0031 (câu lẻ), P7-0012 (nhóm câu) */
  @Index('UQ_passages_code', { unique: true })
  @Column({ type: 'varchar', length: 20, nullable: true })
  code!: string | null;

  @Column({ type: 'text', nullable: true })
  translation!: string;

  @Column({ name: 'audio_url', type: 'text', nullable: true })
  audioUrl!: string;

  @Column({ type: 'text', nullable: true })
  transcript!: string;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt!: Date;
}
