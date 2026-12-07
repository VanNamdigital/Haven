import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ApprovalActionType } from './enums';
import { UserEntity } from './user.entity';
import { WorkflowInstanceEntity } from './workflow-instance.entity';
import { WorkflowStepInstanceEntity } from './workflow-step-instance.entity';

@Entity({ name: 'approval_actions' })
@Index(['workflowInstanceId', 'createdAt'])
export class ApprovalActionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_instance_id', type: 'uuid' })
  workflowInstanceId!: string;

  @Column({ name: 'step_instance_id', type: 'uuid', nullable: true })
  stepInstanceId!: string | null;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId!: string;

  @Column({ type: 'varchar', length: 32 })
  action!: ApprovalActionType;

  @Column({ type: 'text', nullable: true })
  comment!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;

  @ManyToOne(() => WorkflowInstanceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workflow_instance_id' })
  workflowInstance!: WorkflowInstanceEntity;

  @ManyToOne(() => WorkflowStepInstanceEntity, (step) => step.approvalActions, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'step_instance_id' })
  stepInstance!: WorkflowStepInstanceEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'actor_id' })
  actor!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
