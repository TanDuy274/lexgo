import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';

@Entity('grammar_topics', { schema: 'content_svc' })
export class GrammarTopic {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true, length: 50 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  @Column({ length: 10, default: 'en' })
  language!: string;

  @ManyToOne(() => GrammarTopic)
  @JoinColumn({ name: 'parent_id' })
  parent!: GrammarTopic;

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
