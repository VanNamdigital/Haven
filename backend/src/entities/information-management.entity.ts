import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'information_releases' })
@Index(['workspaceId', 'fileId'])
@Unique('uq_information_release_cycle', ['fileId', 'lifecycleVersion'])
export class InformationReleaseEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'file_id', type: 'uuid' }) fileId!: string;
  @Column({ name: 'file_version_id', type: 'uuid' }) fileVersionId!: string;
  @Column({ name: 'lifecycle_version', type: 'int' }) lifecycleVersion!: number;
  @Column({ name: 'from_state', type: 'varchar', length: 64 }) fromState!: string;
  @Column({ name: 'to_state', type: 'varchar', length: 64 }) toState!: string;
  @Column({ name: 'file_name', type: 'varchar', length: 255 }) fileName!: string;
  @Column({ type: 'jsonb' }) snapshot!: Record<string, unknown>;
  @Column({ name: 'snapshot_hash', type: 'varchar', length: 64 }) snapshotHash!: string;
  @Column({ name: 'approval_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  approvalIds!: string[];
  @Column({ type: 'text', nullable: true }) reason!: string | null;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
}

@Entity({ name: 'information_requirements' })
@Unique('uq_information_requirement_code', ['workspaceId', 'code'])
export class InformationRequirementEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 128 }) code!: string;
  @Column({ type: 'varchar', length: 16 }) kind!: 'OIR' | 'AIR' | 'PIR' | 'EIR';
  @Column({ type: 'varchar', length: 255 }) title!: string;
  @Column({ type: 'int', default: 1 }) revision!: number;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) criteria!: Array<{
    key: string;
    description: string;
    required: boolean;
  }>;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt!: Date;
}

@Entity({ name: 'information_deliverables' })
@Index(['workspaceId', 'taskTeam'])
@Unique('uq_information_deliverable_code', ['workspaceId', 'code'])
export class InformationDeliverableEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 128 }) code!: string;
  @Column({ type: 'varchar', length: 255 }) title!: string;
  @Column({ name: 'task_team', type: 'varchar', length: 128 }) taskTeam!: string;
  @Column({ name: 'contract_package', type: 'varchar', length: 128 }) contractPackage!: string;
  @Column({ name: 'requirement_id', type: 'uuid', nullable: true }) requirementId!: string | null;
  @Column({ name: 'responsible_user_id', type: 'uuid' }) responsibleUserId!: string;
  @Column({ name: 'milestone', type: 'varchar', length: 128 }) milestone!: string;
  @Column({ name: 'planned_at', type: 'timestamptz' }) plannedAt!: Date;
  @Column({ name: 'baseline_at', type: 'timestamptz' }) baselineAt!: Date;
  @Column({ name: 'dependency_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  dependencyIds!: string[];
  @Column({ type: 'varchar', length: 32, default: 'PLANNED' }) status!:
    'PLANNED' | 'SUBMITTED' | 'ACCEPTED' | 'REJECTED';
  @Column({ name: 'release_id', type: 'uuid', nullable: true }) releaseId!: string | null;
  @Column({ name: 'submission_snapshot', type: 'jsonb', nullable: true })
  submissionSnapshot!: Record<string, unknown> | null;
  @Column({ name: 'decision', type: 'jsonb', nullable: true }) decision!: Record<
    string,
    unknown
  > | null;
  @Column({ name: 'history', type: 'jsonb', default: () => "'[]'::jsonb" }) history!: Array<
    Record<string, unknown>
  >;
  @Column({ name: 'lock_version', type: 'int', default: 1 }) lockVersion!: number;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt!: Date;
}

@Entity({ name: 'information_handover_packages' })
@Unique('uq_information_handover_code', ['workspaceId', 'code'])
export class InformationHandoverEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 128 }) code!: string;
  @Column({ type: 'varchar', length: 255 }) title!: string;
  @Column({ name: 'recipient_ids', type: 'jsonb' }) recipientIds!: string[];
  @Column({ name: 'manifest', type: 'jsonb' }) manifest!: Record<string, unknown>;
  @Column({ name: 'manifest_hash', type: 'varchar', length: 64 }) manifestHash!: string;
  @Column({ name: 'receipts', type: 'jsonb', default: () => "'[]'::jsonb" }) receipts!: Array<
    Record<string, unknown>
  >;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
}
