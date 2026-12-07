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
import { WorkspaceMemberEntity } from './workspace-member.entity';
import { FolderEntity } from './folder.entity';
import { FileEntity } from './file.entity';
import { WorkspaceType, VersionRetentionMode } from './enums';
import { UserEntity } from './user.entity';
import { TagEntity } from './tag.entity';
import { WorkspaceCapabilityEntity } from './workspace-capability.entity';

export type WorkspaceSharingPolicy = {
  allowPublicLinks: boolean;
  allowExternalUsers: boolean;
  allowAnonymousLinks: boolean;
  requireLinkExpiry: boolean;
  requireLinkPassword: boolean;
  allowPublicDownload: boolean;
  allowPublicEdit: boolean;
  allowResharing: boolean;
  allowedExternalDomains: string[];
  blockedFileExtensions: string[];
  maxLinkExpiryDays: number | null;
};

export type WorkspaceRetentionPolicy = {
  trashRetentionDays: number;
  legalHoldEnabled: boolean;
};

export const DEFAULT_WORKSPACE_SHARING_POLICY: WorkspaceSharingPolicy = {
  allowPublicLinks: true,
  allowExternalUsers: false,
  allowAnonymousLinks: true,
  requireLinkExpiry: false,
  requireLinkPassword: false,
  allowPublicDownload: true,
  allowPublicEdit: false,
  allowResharing: true,
  allowedExternalDomains: [],
  blockedFileExtensions: ['exe', 'bat', 'cmd', 'ps1', 'vbs', 'scr', 'msi'],
  maxLinkExpiryDays: null,
};

export const DEFAULT_WORKSPACE_RETENTION_POLICY: WorkspaceRetentionPolicy = {
  trashRetentionDays: 30,
  legalHoldEnabled: false,
};

@Entity({ name: 'workspaces' })
@Index(['name'], { unique: true })
@Index('idx_workspaces_solution_profile_key', ['solutionProfileKey'])
export class WorkspaceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 24 })
  type!: WorkspaceType;

  @Column({ name: 'solution_profile_key', type: 'varchar', length: 64, default: 'simple_drive' })
  solutionProfileKey!: string;

  /** Active WorkspacePresetBindingEntity id — provenance for the resolved Preset */
  @Column({ name: 'active_preset_binding_id', type: 'uuid', nullable: true })
  activePresetBindingId!: string | null;

  @Column({ type: 'varchar', length: 1000, default: '' })
  description!: string;

  @Column({ name: 'storage_quota_bytes', type: 'bigint', default: '10737418240' })
  storageQuotaBytes!: string;

  @Column({ name: 'storage_used_bytes', type: 'bigint', default: '0' })
  storageUsedBytes!: string;

  @Column({ name: 'quota_limit_bytes', type: 'bigint', nullable: true })
  quotaLimitBytes!: string | null;

  @Column({ name: 'avatar_url', type: 'varchar', length: 1000, nullable: true })
  avatarUrl!: string | null;

  @Column({ type: 'varchar', length: 24, default: '#0f6cbd' })
  color!: string;

  @Column({ name: 'tags', type: 'text', array: true, default: '{}' })
  workspaceTags!: string[];

  @Column({ type: 'varchar', length: 24, default: 'private' })
  visibility!: string;

  @Column({ name: 'default_member_role', type: 'varchar', length: 24, default: 'viewer' })
  defaultMemberRole!: string;

  @Column({ name: 'allow_member_invite', type: 'boolean', default: false })
  allowMemberInvite!: boolean;

  @Column({ name: 'allow_public_share_link', type: 'boolean', default: true })
  allowPublicShareLink!: boolean;

  @Column({ name: 'is_archived', type: 'boolean', default: false })
  isArchived!: boolean;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt!: Date | null;

  @Column({ name: 'last_activity_at', type: 'timestamptz', nullable: true })
  lastActivityAt!: Date | null;

  @Column({ name: 'allowed_extensions', type: 'text', array: true, default: '{}' })
  allowedExtensions!: string[];

  @Column({ name: 'denied_extensions', type: 'text', array: true, default: '{}' })
  deniedExtensions!: string[];

  @Column({ name: 'allowed_mime_types', type: 'text', array: true, default: '{}' })
  allowedMimeTypes!: string[];

  @Column({ name: 'denied_mime_types', type: 'text', array: true, default: '{}' })
  deniedMimeTypes!: string[];

  @Column({
    name: 'version_retention_mode',
    type: 'varchar',
    length: 24,
    default: VersionRetentionMode.KEEP_ALL,
  })
  versionRetentionMode!: VersionRetentionMode;

  @Column({ name: 'version_retention_value', type: 'int', default: 0 })
  versionRetentionValue!: number;

  @Column({ name: 'default_permissions', type: 'jsonb', default: () => "'{}'::jsonb" })
  defaultPermissions!: Record<string, unknown>;

  @Column({ name: 'sharing_policy', type: 'jsonb', default: () => "'{}'::jsonb" })
  sharingPolicy!: Partial<WorkspaceSharingPolicy>;

  @Column({ name: 'retention_policy', type: 'jsonb', default: () => "'{}'::jsonb" })
  retentionPolicy!: Partial<WorkspaceRetentionPolicy>;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => UserEntity, (user) => user.createdWorkspaces, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany(() => WorkspaceMemberEntity, (member) => member.workspace)
  members!: WorkspaceMemberEntity[];

  @OneToMany(() => FolderEntity, (folder) => folder.workspace)
  folders!: FolderEntity[];

  @OneToMany(() => FileEntity, (file) => file.workspace)
  files!: FileEntity[];

  @OneToMany(() => TagEntity, (tag) => tag.workspace)
  tags!: TagEntity[];

  @OneToMany(() => WorkspaceCapabilityEntity, (assignment) => assignment.workspace)
  workspaceCapabilities!: WorkspaceCapabilityEntity[];
}
