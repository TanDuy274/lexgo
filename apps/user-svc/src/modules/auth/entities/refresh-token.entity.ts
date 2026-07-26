import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('refresh_tokens', { schema: 'user_svc' })
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  // Expose userId như plain column để service dùng trực tiếp mà không cần eager load User
  @Column({ name: 'user_id', type: 'uuid', insert: false, update: false })
  userId!: string;

  @Index()
  @Column({ name: 'token_hash', unique: true })
  tokenHash!: string;

  @Column({ name: 'expires_at' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'timestamp', nullable: true })
  usedAt!: Date | null;

  @Column({ name: 'replaced_by_token_hash', nullable: true })
  replacedByTokenHash!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
