import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Durable intent: retain metadata and quota until object deletion succeeds. */
@Entity({ name: 'version_retention_cleanups' })
@Index(['nextAttemptAt'])
export class VersionRetentionCleanupEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'file_id', type: 'uuid' }) fileId!: string;
  @Column({ name: 'version_id', type: 'uuid', unique: true }) versionId!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'pool_owner_user_id', type: 'uuid' }) poolOwnerUserId!: string;
  @Column({ name: 'storage_key', type: 'varchar', length: 512, unique: true }) storageKey!: string;
  @Column({ name: 'size_bytes', type: 'bigint' }) sizeBytes!: string;
  @Column({ type: 'int', default: 0 }) attempts!: number;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
  @Column({ name: 'next_attempt_at', type: 'timestamptz', default: () => 'now()' }) nextAttemptAt!: Date;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt!: Date;
}
