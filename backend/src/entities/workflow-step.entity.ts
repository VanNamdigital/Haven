import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { WorkflowApprovalMode, WorkflowAssigneeType } from './enums';
import { WorkflowStepInstanceEntity } from './workflow-step-instance.entity';
import { WorkflowTemplateEntity } from './workflow-template.entity';

@Entity({ name: 'workflow_steps' })
@Index(['workflowTemplateId', 'stepOrder'])
export class WorkflowStepEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_template_id', type: 'uuid' })
  workflowTemplateId!: string;

  @Column({ name: 'step_order', type: 'int' })
  stepOrder!: number;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ name: 'approval_mode', type: 'varchar', length: 32, default: WorkflowApprovalMode.SINGLE })
  approvalMode!: WorkflowApprovalMode;

  @Column({ name: 'assignee_type', type: 'varchar', length: 32, default: WorkflowAssigneeType.USER })
  assigneeType!: WorkflowAssigneeType;

  @Column({ name: 'assignee_value', type: 'varchar', length: 255 })
  assigneeValue!: string;

  @Column({ name: 'deadline_hours', type: 'int', nullable: true })
  deadlineHours!: number | null;

  @Column({ name: 'allow_reject', type: 'boolean', default: true })
  allowReject!: boolean;

  @Column({ name: 'allow_request_changes', type: 'boolean', default: true })
  allowRequestChanges!: boolean;

  @Column({ name: 'allow_delegate', type: 'boolean', default: false })
  allowDelegate!: boolean;

  @ManyToOne(() => WorkflowTemplateEntity, (template) => template.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workflow_template_id' })
  template!: WorkflowTemplateEntity;

  @OneToMany(() => WorkflowStepInstanceEntity, (instance) => instance.step)
  stepInstances!: WorkflowStepInstanceEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
