import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('vocab_topics', { schema: 'content_svc' })
export class VocabTopic {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true, length: 50 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  @Column({ length: 10, default: 'en' })
  language!: string;

  @Column({
    name: 'review_status',
    type: 'enum',
    enum: ['pending', 'approved', 'rejected'],
    default: 'approved',
  })
  reviewStatus!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
