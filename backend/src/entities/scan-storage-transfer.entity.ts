import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';
@Entity({ name: 'scan_storage_transfers' })
@Index(['fileId', 'status'])
export class ScanStorageTransferEntity {
  @PrimaryColumn({ type: 'uuid' }) id!: string;
  @Column({ name: 'file_id', type: 'uuid' }) fileId!: string;
  @Column({ name: 'version_id', type: 'uuid' }) versionId!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'source_area', type: 'varchar', length: 16 }) sourceArea!: 'temp' | 'original';
  @Column({ name: 'target_area', type: 'varchar', length: 16 }) targetArea!: 'original' | 'quarantine';
  @Column({ name: 'source_key', type: 'varchar', length: 512 }) sourceKey!: string;
  @Column({ name: 'target_key', type: 'varchar', length: 512 }) targetKey!: string;
  @Column({ name: 'size_bytes', type: 'bigint' }) sizeBytes!: string;
  @Column({ name: 'source_version', type: 'jsonb' }) sourceVersion!: Record<string, unknown>;
  @Column({ type: 'varchar', length: 16 }) status!: 'PREPARED' | 'COMMITTED' | 'CLEANED';
  @Column({ type: 'int', default: 0 }) attempts!: number;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @Column({ name: 'target_purged_at', type: 'timestamptz', nullable: true }) targetPurgedAt!: Date | null;
}
