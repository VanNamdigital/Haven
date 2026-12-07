import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { WorkspaceEntity } from './workspace.entity';
import { UserEntity } from './user.entity';
import { SharePermission, ShareResourceType, FileAclPrincipalType, FileAclType } from './enums';

@Entity({ name: 'file_acls' })
@Index(['workspaceId', 'resourceType', 'resourceId'])
@Index(['workspaceId', 'principalType', 'principalId'])
export class FileAclEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'resource_type', type: 'varchar', length: 12 })
  resourceType!: ShareResourceType;

  @Column({ name: 'resource_id', type: 'uuid' })
  resourceId!: string;

  @Column({ name: 'principal_type', type: 'varchar', length: 8 })
  principalType!: FileAclPrincipalType;

  @Column({ name: 'principal_id', type: 'uuid' })
  principalId!: string;

  @Column({ type: 'varchar', length: 24 })
  permission!: SharePermission;

  @Column({ type: 'varchar', length: 8, default: () => "'allow'" })
  type!: FileAclType;

  @Column({ name: 'inherited_from', type: 'uuid', nullable: true })
  inheritedFrom!: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt!: Date | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @ManyToOne(() => FileAclEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'inherited_from' })
  inheritedFromAcl!: FileAclEntity | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
