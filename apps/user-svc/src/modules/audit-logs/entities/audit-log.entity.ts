import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * FR-25: nhật ký thao tác quản trị. api-gateway ghi lại mọi request thay đổi dữ liệu của tài khoản admin /
 * content_manager (và các lần đăng nhập cổng quản trị) rồi gửi sang đây. Chỉ thêm, không sửa / xóa qua API.
 * actor_* chép lại lúc ghi (không FK): tài khoản bị xóa / đổi tên thì nhật ký vẫn giữ nguyên người đã làm.
 */
@Entity('audit_logs', { schema: 'user_svc' })
@Index('ix_audit_logs_created_at', ['createdAt'])
@Index('ix_audit_logs_actor', ['actorId', 'createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId!: string | null;

  @Column({
    name: 'actor_username',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  actorUsername!: string | null;

  @Column({
    name: 'actor_roles',
    type: 'text',
    array: true,
    default: () => "'{}'",
  })
  actorRoles!: string[];

  /** Khóa thao tác đã chuẩn hóa: "<service> <METHOD> <path, id thay bằng :id>", vd. "content-svc PATCH /questions/:id/review" */
  @Column({ type: 'varchar', length: 200 })
  action!: string;

  @Column({ type: 'varchar', length: 30 })
  service!: string;

  @Column({ type: 'varchar', length: 10 })
  method!: string;

  @Column({ type: 'varchar', length: 500 })
  path!: string;

  /** id đầu tiên trong đường dẫn (câu hỏi, đề, người dùng…), để lọc theo đối tượng */
  @Column({ name: 'resource_id', type: 'varchar', length: 100, nullable: true })
  resourceId!: string | null;

  @Column({ name: 'status_code', type: 'int' })
  statusCode!: number;

  /** Vài trường an toàn của body (trạng thái, vai trò, lý do, tiêu đề…); không bao giờ chứa mật khẩu / token */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  detail!: Record<string, unknown>;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 300, nullable: true })
  userAgent!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
