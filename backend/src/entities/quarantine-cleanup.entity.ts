import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type QuarantineCleanupObject = { area: 'original' | 'temp' | 'quarantine'; key: string };

/** No file FK: the intent must survive until external deletion and DB commit finish. */
@Entity({ name: 'quarantine_cleanups' })
export class QuarantineCleanupEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Index({ unique: true }) @Column({ name: 'file_id', type: 'uuid' }) fileId!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'pool_owner_user_id', type: 'uuid' }) poolOwnerUserId!: string;
  @Column({ name: 'requested_by', type: 'uuid' }) requestedBy!: string;
  @Column({ type: 'jsonb' }) objects!: QuarantineCleanupObject[];
  @Column({ name: 'release_bytes', type: 'bigint' }) releaseBytes!: string;
  @Column({ type: 'integer', default: 0 }) attempts!: number;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
  @Index() @Column({ name: 'next_attempt_at', type: 'timestamptz', default: () => 'now()' }) nextAttemptAt!: Date;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt!: Date;
}
