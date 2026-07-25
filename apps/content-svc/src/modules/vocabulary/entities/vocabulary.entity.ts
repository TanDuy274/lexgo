import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, DeleteDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { VocabTopic } from '../taxonomy/entities/vocab-topic.entity';

@Entity('vocabulary', { schema: 'content_svc' })
export class Vocabulary {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 100 })
  word: string;

  @Column({ length: 10, default: 'en' })
  language: string;

  @Column({ name: 'part_of_speech', length: 20, nullable: true })
  partOfSpeech: string;

  @Column({ length: 100, nullable: true })
  pronunciation: string;

  @Column({ name: 'audio_url', type: 'text', nullable: true })
  audioUrl: string;

  @Column({ name: 'meaning_vi', type: 'text', nullable: true })
  meaningVi: string;

  @Column({ name: 'meaning_en', type: 'text', nullable: true })
  meaningEn: string;

  @Column({ name: 'example_sentence', type: 'text', nullable: true })
  exampleSentence: string;

  @ManyToOne(() => VocabTopic)
  @JoinColumn({ name: 'topic_id' })
  topic: VocabTopic;

  @Column({ length: 20, nullable: true })
  difficulty: string;

  @Column({ name: 'is_ai_generated', default: false })
  isAiGenerated: boolean;

  @Column({ name: 'review_status', length: 20, default: 'approved' })
  reviewStatus: string;

  @Column({ type: 'varchar', nullable: true })
  embedding: any;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date;
}\n