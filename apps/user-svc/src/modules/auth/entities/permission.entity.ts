import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('permissions', { schema: 'user_svc' })
export class Permission {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  code!: string;

  @Column({ nullable: true })
  description!: string;
}
