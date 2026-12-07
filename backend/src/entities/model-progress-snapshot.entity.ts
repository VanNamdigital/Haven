import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { FileEntity } from './file.entity';
import { FileVersionEntity } from './file-version.entity';
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'model_progress_snapshots' })
@Index(['workspaceId', 'fileId', 'snapshotDate'])
export class ModelProgressSnapshotEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'file_version_id', type: 'uuid', nullable: true })
  fileVersionId!: string | null;

  @Column({ name: 'snapshot_date', type: 'timestamptz' })
  snapshotDate!: Date;

  @Column({ name: 'completed_percent', type: 'numeric', precision: 5, scale: 2, default: 0 })
  completedPercent!: string;

  @Column({ name: 'object_count', type: 'integer', default: 0 })
  objectCount!: number;

  @Column({ name: 'status_counts_json', type: 'jsonb', default: () => "'{}'::jsonb" })
  statusCountsJson!: Record<string, number>;

  @Column({ name: 'generated_by', type: 'uuid' })
  generatedBy!: string;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => FileEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => FileVersionEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'file_version_id' })
  fileVersion!: FileVersionEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'generated_by' })
  generatedByUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
