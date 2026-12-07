import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { FileEntity } from './file.entity';
import { FileVersionEntity } from './file-version.entity';
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'workspace_document_links' })
@Index(['workspaceId', 'sourceType', 'sourceId'])
@Index(['workspaceId', 'fileId'])
@Index('uq_workspace_document_link_source_file', ['workspaceId', 'sourceType', 'sourceId', 'fileId', 'fileVersionId', 'linkType'], {
  unique: true,
})
export class WorkspaceDocumentLinkEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'source_type', type: 'varchar', length: 48 })
  sourceType!: string;

  @Column({ name: 'source_id', type: 'uuid' })
  sourceId!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'file_version_id', type: 'uuid', nullable: true })
  fileVersionId!: string | null;

  @Column({ name: 'link_type', type: 'varchar', length: 32, default: 'reference' })
  linkType!: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  label!: string | null;

  @Column({ name: 'metadata_json', type: 'jsonb', default: () => "'{}'::jsonb" })
  metadataJson!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => FileEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => FileVersionEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'file_version_id' })
  fileVersion!: FileVersionEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
