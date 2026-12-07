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
import type { ApprovalWorkflowDef } from '@modules/platform/presets/preset-types';

export type ApprovalInstanceStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

@Entity({ name: 'approval_workflow_instances' })
@Index(['workspaceId'])
@Index(['resourceType', 'resourceId'])
@Index(['status'])
export class ApprovalWorkflowInstanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  /** Reference to the Preset approvalWorkflows[].key that started this instance */
  @Column({ name: 'workflow_key', type: 'varchar', length: 128 })
  workflowKey!: string;

  /** Frozen definition snapshot at start time */
  @Column({ name: 'definition_snapshot', type: 'jsonb' })
  definitionSnapshot!: ApprovalWorkflowDef;

  @Column({ name: 'resource_type', type: 'varchar', length: 32 })
  resourceType!: 'FILE' | 'FILE_VERSION' | 'TRANSMITTAL';

  @Column({ name: 'resource_id', type: 'uuid' })
  resourceId!: string;

  @Column({ name: 'pinned_file_version_id', type: 'uuid', nullable: true })
  pinnedFileVersionId!: string | null;

  @Column({ name: 'resource_snapshot', type: 'jsonb', nullable: true })
  resourceSnapshot!: Record<string, unknown> | null;

  @Column({ name: 'resource_snapshot_hash', type: 'varchar', length: 64, nullable: true })
  resourceSnapshotHash!: string | null;

  @Column({ name: 'due_at', type: 'timestamptz', nullable: true })
  dueAt!: Date | null;

  @Column({ type: 'varchar', length: 32, default: 'PENDING' })
  status!: ApprovalInstanceStatus;

  @Column({ name: 'started_by', type: 'uuid' })
  startedBy!: string;

  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @OneToMany(() => ApprovalStepInstanceEntity, (s) => s.workflowInstance)
  steps!: ApprovalStepInstanceEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}

export type ApprovalStepStatus =
  | 'PENDING'
  | 'WAITING'
  | 'IN_PROGRESS'
  | 'APPROVED'
  | 'REJECTED'
  | 'SKIPPED';

@Entity({ name: 'approval_step_instances' })
@Index(['workflowInstanceId'])
@Index(['status'])
export class ApprovalStepInstanceEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_instance_id', type: 'uuid' })
  workflowInstanceId!: string;

  @Column({ name: 'step_key', type: 'varchar', length: 128 })
  stepKey!: string;

  @Column({ type: 'varchar', length: 24, default: 'PENDING' })
  status!: ApprovalStepStatus;

  @Column({ name: 'approver_user_id', type: 'uuid', nullable: true })
  approverUserId!: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt!: Date | null;

  @Column({ name: 'decision_comment', type: 'text', nullable: true })
  decisionComment!: string | null;

  @Column({ name: 'esign_envelope_id', type: 'uuid', nullable: true })
  eSignEnvelopeId!: string | null;

  @Column({ name: 'due_at', type: 'timestamptz', nullable: true })
  dueAt!: Date | null;

  @Column({ name: 'delegated_from', type: 'uuid', nullable: true })
  delegatedFrom!: string | null;
  @Column({ name: 'escalated_at', type: 'timestamptz', nullable: true })
  escalatedAt!: Date | null;

  @ManyToOne(() => ApprovalWorkflowInstanceEntity, (w) => w.steps, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workflow_instance_id' })
  workflowInstance!: ApprovalWorkflowInstanceEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}

export type ESignEnvelopeStatus =
  | 'CREATED'
  | 'SENT'
  | 'SIGNED'
  | 'DECLINED'
  | 'VOIDED'
  | 'ERROR';

@Entity({ name: 'esign_envelopes' })
@Index(['status'])
@Index(['approvalStepInstanceId'])
export class ESignEnvelopeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'provider', type: 'varchar', length: 64 })
  provider!: string;

  @Column({ name: 'external_envelope_id', type: 'varchar', length: 255, nullable: true })
  externalEnvelopeId!: string | null;

  @Column({ name: 'approval_step_instance_id', type: 'uuid', nullable: true })
  approvalStepInstanceId!: string | null;

  @Column({ name: 'file_version_id', type: 'uuid', nullable: true })
  fileVersionId!: string | null;

  @Column({ type: 'varchar', length: 32, default: 'CREATED' })
  status!: ESignEnvelopeStatus;

  @Column({ name: 'signer_user_id', type: 'uuid', nullable: true })
  signerUserId!: string | null;

  @Column({ name: 'signed_at', type: 'timestamptz', nullable: true })
  signedAt!: Date | null;

  @Column({ name: 'provider_payload', type: 'jsonb', nullable: true })
  providerPayload!: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
