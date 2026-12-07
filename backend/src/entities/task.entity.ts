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
import { TaskIssueCategory, TaskPriority, TaskSeverity, TaskStatus, TaskType } from './enums';
import { TaskActivityLogEntity } from './task-activity-log.entity';
import { TaskAttachmentEntity } from './task-attachment.entity';
import { TaskBoardEntity } from './task-board.entity';
import { TaskCommentEntity } from './task-comment.entity';
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';
import { WorkflowInstanceEntity } from './workflow-instance.entity';
import { WorkflowStepInstanceEntity } from './workflow-step-instance.entity';

@Entity({ name: 'tasks' })
@Index(['workspaceId', 'status'])
@Index(['workspaceId', 'assigneeId'])
@Index(['workspaceId', 'dueDate'])
@Index(['relatedFileId'])
@Index(['relatedWorkflowInstanceId'])
export class TaskEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'project_id', type: 'uuid', nullable: true })
  projectId!: string | null;

  @Column({ name: 'board_id', type: 'uuid', nullable: true })
  boardId!: string | null;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ name: 'task_type', type: 'varchar', length: 32, default: TaskType.GENERAL })
  taskType!: TaskType;

  @Column({ type: 'varchar', length: 32, default: TaskStatus.TODO })
  status!: TaskStatus;

  @Column({ type: 'varchar', length: 16, default: TaskPriority.NORMAL })
  priority!: TaskPriority;

  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId!: string | null;

  @Column({ name: 'reporter_id', type: 'uuid', nullable: true })
  reporterId!: string | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @Column({ name: 'due_date', type: 'timestamptz', nullable: true })
  dueDate!: Date | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @Column({ name: 'related_file_id', type: 'uuid', nullable: true })
  relatedFileId!: string | null;

  @Column({ name: 'related_file_version_id', type: 'uuid', nullable: true })
  relatedFileVersionId!: string | null;

  @Column({ name: 'related_workflow_instance_id', type: 'uuid', nullable: true })
  relatedWorkflowInstanceId!: string | null;

  @Column({ name: 'related_workflow_step_id', type: 'uuid', nullable: true })
  relatedWorkflowStepId!: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  severity!: TaskSeverity | null;

  @Column({ name: 'issue_category', type: 'varchar', length: 32, nullable: true })
  issueCategory!: TaskIssueCategory | null;

  @Column({ name: 'root_cause', type: 'text', nullable: true })
  rootCause!: string | null;

  @Column({ name: 'resolution_note', type: 'text', nullable: true })
  resolutionNote!: string | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => TaskBoardEntity, (board) => board.tasks, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'board_id' })
  board!: TaskBoardEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assignee_id' })
  assignee!: UserEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reporter_id' })
  reporter!: UserEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @ManyToOne(() => FileEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'related_file_id' })
  relatedFile!: FileEntity | null;

  @ManyToOne(() => FileVersionEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'related_file_version_id' })
  relatedFileVersion!: FileVersionEntity | null;

  @ManyToOne(() => WorkflowInstanceEntity, (instance) => instance.tasks, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'related_workflow_instance_id' })
  relatedWorkflowInstance!: WorkflowInstanceEntity | null;

  @ManyToOne(() => WorkflowStepInstanceEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'related_workflow_step_id' })
  relatedWorkflowStep!: WorkflowStepInstanceEntity | null;

  @OneToMany(() => TaskCommentEntity, (comment) => comment.task)
  comments!: TaskCommentEntity[];

  @OneToMany(() => TaskAttachmentEntity, (attachment) => attachment.task)
  attachments!: TaskAttachmentEntity[];

  @OneToMany(() => TaskActivityLogEntity, (activity) => activity.task)
  activityLogs!: TaskActivityLogEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
