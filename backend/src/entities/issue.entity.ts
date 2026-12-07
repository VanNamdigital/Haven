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
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';
import {
  IssuePriority,
  IssueStatus,
  IssueTargetType,
  IssueThreadType,
  TaskIssueCategory,
  TaskSeverity,
} from './enums';
import { IssueMessageEntity } from './issue-message.entity';
import { IssueAttachmentEntity } from './issue-attachment.entity';
import { IssueMentionEntity } from './issue-mention.entity';
import { IssueLocationEntity } from './issue-location.entity';
import { IssueWatcherEntity } from './issue-watcher.entity';

@Entity({ name: 'issues' })
@Index(['workspaceId', 'targetType', 'targetId'])
@Index(['workspaceId', 'status'])
@Index(['workspaceId', 'updatedAt'])
export class IssueEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'target_type', type: 'varchar', length: 32 })
  targetType!: IssueTargetType;

  @Column({ name: 'target_id', type: 'uuid' })
  targetId!: string;

  @Column({ name: 'thread_type', type: 'varchar', length: 32, default: IssueThreadType.ISSUE })
  threadType!: IssueThreadType;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'varchar', length: 24, default: IssueStatus.OPEN })
  status!: IssueStatus;

  @Column({ type: 'varchar', length: 16, default: IssuePriority.MEDIUM })
  priority!: IssuePriority;

  @Column({ type: 'varchar', length: 16, nullable: true })
  severity!: TaskSeverity | null;

  @Column({ name: 'issue_category', type: 'varchar', length: 32, nullable: true })
  issueCategory!: TaskIssueCategory | null;

  @Column({ name: 'root_cause', type: 'text', nullable: true })
  rootCause!: string | null;

  @Column({ name: 'resolution_note', type: 'text', nullable: true })
  resolutionNote!: string | null;

  @Column({ name: 'due_date', type: 'timestamptz', nullable: true })
  dueDate!: Date | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @Column({ name: 'assigned_to', type: 'uuid', nullable: true })
  assignedTo!: string | null;

  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt!: Date | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_to' })
  assignedToUser!: UserEntity | null;

  @OneToMany(() => IssueMessageEntity, (message) => message.issue)
  messages!: IssueMessageEntity[];

  @OneToMany(() => IssueAttachmentEntity, (attachment) => attachment.issue)
  attachments!: IssueAttachmentEntity[];

  @OneToMany(() => IssueMentionEntity, (mention) => mention.issue)
  mentions!: IssueMentionEntity[];

  @OneToMany(() => IssueLocationEntity, (location) => location.issue)
  locations!: IssueLocationEntity[];

  @OneToMany(() => IssueWatcherEntity, (watcher) => watcher.issue)
  watchers!: IssueWatcherEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
