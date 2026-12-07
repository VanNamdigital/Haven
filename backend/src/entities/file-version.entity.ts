import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { FileEntity } from './file.entity';
import { UserEntity } from './user.entity';
import { FileVersionStatus } from './enums';

@Entity({ name: 'file_versions' })
@Unique('uq_file_version_number', ['fileId', 'versionNumber'])
@Index(['fileId', 'isCurrent'])
export class FileVersionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'version_number', type: 'int' })
  versionNumber!: number;

  @Column({ name: 'storage_key', type: 'varchar', length: 512 })
  storageKey!: string;

  @Column({ name: 'size_bytes', type: 'bigint' })
  sizeBytes!: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 255 })
  mimeType!: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  checksum!: string | null;

  @Column({ type: 'varchar', length: 1024, nullable: true })
  comment!: string | null;

  @Column({ name: 'is_current', type: 'boolean', default: false })
  isCurrent!: boolean;

  @Column({ name: 'retention_requested_at', type: 'timestamptz', nullable: true })
  retentionRequestedAt!: Date | null;

  @Column({ name: 'quota_released_at', type: 'timestamptz', nullable: true })
  quotaReleasedAt!: Date | null;

  @Column({ type: 'varchar', length: 32, default: FileVersionStatus.DRAFT })
  status!: FileVersionStatus;

  @Column({ name: 'metadata_snapshot', type: 'jsonb', default: () => "'{}'::jsonb" })
  metadataSnapshot!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => FileEntity, (file) => file.versions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
