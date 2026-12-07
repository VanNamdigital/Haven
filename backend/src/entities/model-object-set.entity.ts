import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FileEntity } from './file.entity';
import { FileVersionEntity } from './file-version.entity';
import { ModelProgressEventEntity } from './model-progress-event.entity';
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'model_object_sets' })
@Index(['workspaceId', 'fileId'])
@Index(['workspaceId', 'fileVersionId'])
export class ModelObjectSetEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'file_version_id', type: 'uuid', nullable: true })
  fileVersionId!: string | null;

  @Column({ type: 'varchar', length: 180 })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ name: 'object_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  objectIds!: string[];

  @Column({ name: 'filter_json', type: 'jsonb', default: () => "'{}'::jsonb" })
  filterJson!: Record<string, unknown>;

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

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @OneToMany(() => ModelProgressEventEntity, (event) => event.objectSet)
  progressEvents!: ModelProgressEventEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
