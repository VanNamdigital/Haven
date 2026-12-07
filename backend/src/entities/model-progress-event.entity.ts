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
import { ModelProgressStatus } from './enums';
import { ModelObjectSetEntity } from './model-object-set.entity';
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'model_progress_events' })
@Index(['workspaceId', 'fileId', 'effectiveDate'])
@Index(['objectSetId', 'effectiveDate'])
export class ModelProgressEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'file_version_id', type: 'uuid', nullable: true })
  fileVersionId!: string | null;

  @Column({ name: 'object_set_id', type: 'uuid' })
  objectSetId!: string;

  @Column({ type: 'varchar', length: 32 })
  status!: ModelProgressStatus;

  @Column({ name: 'effective_date', type: 'timestamptz' })
  effectiveDate!: Date;

  @Column({ name: 'planned_start', type: 'timestamptz', nullable: true })
  plannedStart!: Date | null;

  @Column({ name: 'planned_end', type: 'timestamptz', nullable: true })
  plannedEnd!: Date | null;

  @Column({ name: 'actual_start', type: 'timestamptz', nullable: true })
  actualStart!: Date | null;

  @Column({ name: 'actual_end', type: 'timestamptz', nullable: true })
  actualEnd!: Date | null;

  @Column({ name: 'percent_complete', type: 'numeric', precision: 5, scale: 2, nullable: true })
  percentComplete!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 1 })
  weight!: string;

  @Column({ type: 'text', default: '' })
  note!: string;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => FileEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => FileVersionEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'file_version_id' })
  fileVersion!: FileVersionEntity | null;

  @ManyToOne(() => ModelObjectSetEntity, (objectSet) => objectSet.progressEvents, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'object_set_id' })
  objectSet!: ModelObjectSetEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
