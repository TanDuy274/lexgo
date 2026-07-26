import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('oauth_accounts', { schema: 'user_svc' })
@Unique(['provider', 'providerUid'])
export class OAuthAccount {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, (user) => user.oauthAccounts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'varchar', length: 20 })
  provider!: string; // 'google' — mở rộng thêm provider khác dễ dàng

  @Column({ name: 'provider_uid' })
  providerUid!: string;

  @Column({ name: 'provider_email', type: 'varchar', nullable: true })
  providerEmail!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
