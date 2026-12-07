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
  VersionColumn,
} from 'typeorm';
import { WorkflowStepInstanceStatus } from './enums';
import { ApprovalActionEntity } from './approval-action.entity';
import { WorkflowInstanceEntity } from './workflow-instance.entity';
import { WorkflowStepEntity } from './workflow-step.entity';

@Entity({ name: 'workflow_step_instances' })
@Index(['workflowInstanceId', 'stepOrder'])
export class WorkflowStepInstanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_instance_id', type: 'uuid' })
  workflowInstanceId!: string;

  /**
   * Later template revisions may replace live step rows. Execution continues
   * from the immutable template-version snapshot when this legacy pointer is
   * nullified by the database.
   */
  @Column({ name: 'workflow_step_id', type: 'uuid', nullable: true })
  workflowStepId!: string | null;

  @Column({ name: 'step_order', type: 'int' })
  stepOrder!: number;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'varchar', length: 32, default: WorkflowStepInstanceStatus.PENDING })
  status!: WorkflowStepInstanceStatus;

  @VersionColumn()
  version!: number;

  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId!: string | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @Column({ name: 'due_at', type: 'timestamptz', nullable: true })
  dueAt!: Date | null;

  @ManyToOne(() => WorkflowInstanceEntity, (instance) => instance.stepInstances, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workflow_instance_id' })
  workflowInstance!: WorkflowInstanceEntity;

  @ManyToOne(() => WorkflowStepEntity, (step) => step.stepInstances, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'workflow_step_id' })
  step!: WorkflowStepEntity | null;

  @OneToMany(() => ApprovalActionEntity, (action) => action.stepInstance)
  approvalActions!: ApprovalActionEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
