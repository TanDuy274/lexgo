import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToMany,
  JoinTable,
} from 'typeorm';
import { Vocabulary } from './vocabulary.entity';

@Entity('vocabulary_sets', { schema: 'content_svc' })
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

  @ManyToMany(() => Vocabulary)
  @JoinTable({
    name: 'vocabulary_set_items',
    joinColumn: { name: 'set_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'vocabulary_id', referencedColumnName: 'id' },
  })
  vocabularies!: Vocabulary[];
}
