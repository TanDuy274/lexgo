import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Test } from './test.entity';
import { Passage } from '../../questions/entities/passage.entity';

@Entity('test_passages', { schema: 'content_svc' })
export class TestPassage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'test_id', type: 'uuid' })
  testId!: string;

  @Column({ name: 'passage_id', type: 'uuid' })
  passageId!: string;

  @Column({ name: 'order_no', type: 'integer' })
  orderNo!: number;

  @Column({ name: 'intro_text', type: 'text', nullable: true })
  introText!: string;

  @Column({ name: 'audio_url', type: 'varchar', length: 500, nullable: true })
  audioUrl!: string;

  @ManyToOne(() => Test, (test) => test.testPassages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'test_id' })
  test!: Test;

  @ManyToOne(() => Passage, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'passage_id' })
  passage!: Passage;
}
