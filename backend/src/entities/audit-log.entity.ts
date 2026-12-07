import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from './user.entity';

@Entity({ name: 'audit_logs' })
@Index(['workspaceId', 'createdAt'])
@Index(['userId', 'createdAt'])
export class AuditLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid', nullable: true })
  workspaceId!: string | null;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar', length: 120 })
  action!: string;

  @Column({ name: 'resource_type', type: 'varchar', length: 64 })
  resourceType!: string;

  @Column({ name: 'resource_id', type: 'varchar', length: 128 })
  resourceId!: string;

  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  ipAddress!: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 512, nullable: true })
  userAgent!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  details!: Record<string, unknown>;

  @Column({ name: 'prev_hash', type: 'varchar', length: 128, nullable: true })
  prevHash!: string | null;

  @Column({ name: 'curr_hash', type: 'varchar', length: 128 })
  currHash!: string;

  @Column({ name: 'hash_version', type: 'smallint', default: 1 })
  hashVersion!: number;

  @Column({ name: 'chain_sequence', type: 'bigint', insert: false, update: false })
  chainSequence!: string;

  @ManyToOne(() => UserEntity, (user) => user.auditEntries, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'user_id' })
  user!: UserEntity | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
