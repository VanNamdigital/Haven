import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { WorkspaceEntity } from './workspace.entity';
import { FolderEntity } from './folder.entity';
import { UserEntity } from './user.entity';
import { FileVersionEntity } from './file-version.entity';
import { FileMetadataEntity } from './file-metadata.entity';
import { FileMetadataValueEntity } from './file-metadata-value.entity';
import { FileTagEntity } from './file-tag.entity';
import { FavoriteEntity } from './favorite.entity';
import { AntivirusScanStatus } from './enums';

@Entity({ name: 'files' })
@Unique('uq_file_name_per_folder', ['workspaceId', 'folderId', 'name', 'isDeleted'])
@Index(['workspaceId', 'folderId', 'isDeleted'])
export class FileEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'folder_id', type: 'uuid' })
  folderId!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 32 })
  extension!: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 255 })
  mimeType!: string;

  @Column({ name: 'size_bytes', type: 'bigint' })
  sizeBytes!: string;

  @Column({ name: 'current_version_id', type: 'uuid', nullable: true })
  currentVersionId!: string | null;

  /** Generic lifecycle state key from the bound Preset — NEVER a standard-specific enum */
  @Column({ name: 'state_key', type: 'varchar', length: 64, nullable: true })
  stateKey!: string | null;

  @Column({ name: 'lifecycle_version', type: 'int', default: 0 })
  lifecycleVersion!: number;
  @Column({ name: 'metadata_version', type: 'int', default: 0 })
  metadataVersion!: number;

  /** Current active binding id — for provenance */
  @Column({ name: 'preset_binding_id', type: 'uuid', nullable: true })
  presetBindingId!: string | null;

  @Column({ name: 'is_deleted', type: 'boolean', default: false })
  isDeleted!: boolean;

  @Column({ name: 'purge_requested_at', type: 'timestamptz', nullable: true })
  purgeRequestedAt!: Date | null;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @Column({ name: 'deleted_by', type: 'uuid', nullable: true })
  deletedBy!: string | null;

  @Column({ name: 'locked_by', type: 'uuid', nullable: true })
  lockedBy!: string | null;

  @Column({ name: 'locked_at', type: 'timestamptz', nullable: true })
  lockedAt!: Date | null;

  @Column({
    name: 'antivirus_scan_status',
    type: 'varchar',
    length: 24,
    default: AntivirusScanStatus.PENDING,
  })
  antivirusScanStatus!: AntivirusScanStatus;

  @Column({ name: 'antivirus_scan_result', type: 'varchar', length: 512, nullable: true })
  antivirusScanResult!: string | null;

  @Column({ name: 'antivirus_scan_engine', type: 'varchar', length: 64, nullable: true })
  antivirusScanEngine!: string | null;

  @Column({ name: 'antivirus_scanned_at', type: 'timestamptz', nullable: true })
  antivirusScannedAt!: Date | null;

  @Column({ name: 'quarantine_storage_key', type: 'varchar', length: 512, nullable: true })
  quarantineStorageKey!: string | null;

  @Column({ name: 'legal_hold_until', type: 'timestamptz', nullable: true })
  legalHoldUntil!: Date | null;

  @Column({ name: 'legal_hold_reason', type: 'varchar', length: 512, nullable: true })
  legalHoldReason!: string | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @Column({ name: 'updated_by', type: 'uuid' })
  updatedBy!: string;

  @ManyToOne(() => WorkspaceEntity, (workspace) => workspace.files, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => FolderEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'folder_id' })
  folder!: FolderEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'updated_by' })
  updatedByUser!: UserEntity;

  @OneToMany(() => FileVersionEntity, (version) => version.file)
  versions!: FileVersionEntity[];

  @OneToMany(() => FileTagEntity, (fileTag) => fileTag.file)
  fileTags!: FileTagEntity[];

  @OneToMany(() => FavoriteEntity, (favorite) => favorite.file)
  favorites!: FavoriteEntity[];

  @OneToMany(() => FileMetadataEntity, (metadata) => metadata.file)
  metadataEntries!: FileMetadataEntity[];

  @OneToMany(() => FileMetadataValueEntity, (value) => value.file)
  metadataValues!: FileMetadataValueEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
