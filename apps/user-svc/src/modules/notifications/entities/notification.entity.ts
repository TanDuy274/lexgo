import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

/** Loại thông báo: quyết định biểu tượng ở chuông; thêm loại mới chỉ cần thêm vào đây và vào client */
export const NOTIFICATION_TYPES = [
  'roadmap_ready', // lộ trình học đã sẵn sàng / được cập nhật
  'vocab_due', // có từ đến hạn ôn
  'coach_tip', // gợi ý của AI Coach
  'attempt_scored', // bài làm đã chấm / phân tích xong
  'system', // thông báo chung của hệ thống
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Thông báo trong ứng dụng (chuông ở thanh trên của học viên). Các service khác tạo qua
 * POST /notifications/internal (x-internal-secret); học viên chỉ đọc / đánh dấu đã đọc / xóa của chính mình.
 */
@Entity('notifications', { schema: 'user_svc' })
@Index('ix_notifications_user_created', ['userId', 'createdAt'])
// Producer gửi lại cùng một sự kiện (consumer chạy lại, nhắc hằng ngày…) không tạo thông báo trùng
@Index('ux_notifications_user_dedupe', ['userId', 'dedupeKey'], {
  unique: true,
  where: '"dedupe_key" IS NOT NULL',
})
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_notifications_user',
  })
  user!: User;

  @Column({ type: 'varchar', length: 40 })
  type!: NotificationType;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  body!: string | null;

  /** Đường dẫn trong ứng dụng khi bấm vào thông báo (vd. /library/vocab?review=1) */
  @Column({ type: 'varchar', length: 300, nullable: true })
  link!: string | null;

  /** Khóa chống trùng theo từng user, vd. "vocab_due:2026-10-12" */
  @Column({ name: 'dedupe_key', type: 'varchar', length: 120, nullable: true })
  dedupeKey!: string | null;

  @Column({ name: 'read_at', type: 'timestamp', nullable: true })
  readAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
