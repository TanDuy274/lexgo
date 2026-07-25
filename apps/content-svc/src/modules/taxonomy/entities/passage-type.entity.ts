import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('passage_types', { schema: 'content_svc' })
export class PassageType {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true, length: 50 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  @Column('int', { name: 'applicable_parts', array: true, nullable: true })
  applicableParts!: number[];
}
