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
import { TaskEntity } from './task.entity';
import { UserEntity } from './user.entity';
import { WorkflowInstanceStatus } from './enums';
import { WorkflowStepInstanceEntity } from './workflow-step-instance.entity';
import { WorkflowTemplateEntity } from './workflow-template.entity';
import { WorkflowTemplateVersionEntity } from './workflow-template-version.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'workflow_instances' })
@Index(['workspaceId', 'status'])
@Index(['fileId', 'fileVersionId'])
@Index('idx_workflow_instances_template_version', ['workflowTemplateVersionId'])
export class WorkflowInstanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_template_id', type: 'uuid' })
  workflowTemplateId!: string;

  /** Nullable only for a defensive upgrade path; all new instances set it. */
  @Column({ name: 'workflow_template_version_id', type: 'uuid', nullable: true })
  workflowTemplateVersionId!: string | null;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'file_version_id', type: 'uuid' })
  fileVersionId!: string;

  @Column({ type: 'varchar', length: 32, default: WorkflowInstanceStatus.DRAFT })
  status!: WorkflowInstanceStatus;

  @Column({ name: 'current_step_order', type: 'int', nullable: true })
  currentStepOrder!: number | null;

  @Column({ name: 'started_by', type: 'uuid' })
  startedBy!: string;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt!: Date | null;

  @ManyToOne(() => WorkflowTemplateEntity, (template) => template.instances, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'workflow_template_id' })
  template!: WorkflowTemplateEntity;

  @ManyToOne(() => WorkflowTemplateVersionEntity, (version) => version.instances, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'workflow_template_version_id' })
  templateVersion!: WorkflowTemplateVersionEntity | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => FileEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => FileVersionEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'file_version_id' })
  fileVersion!: FileVersionEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'started_by' })
  startedByUser!: UserEntity;

  @OneToMany(() => WorkflowStepInstanceEntity, (step) => step.workflowInstance)
  stepInstances!: WorkflowStepInstanceEntity[];

  @OneToMany(() => TaskEntity, (task) => task.relatedWorkflowInstance)
  tasks!: TaskEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
