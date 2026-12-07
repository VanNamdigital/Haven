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
import { CapabilityMode, WorkspaceCapabilitySource } from './enums';
import { CapabilityEntity } from './capability.entity';
import { WorkspaceEntity } from './workspace.entity';

/**
 * Per-workspace capability assignment. Capability mode is a gate, not a
 * replacement for a user's workspace permission.
 */
@Entity({ name: 'workspace_capabilities' })
@Index('uq_workspace_capabilities_workspace_capability', ['workspaceId', 'capabilityId'], {
  unique: true,
})
@Index('idx_workspace_capabilities_workspace_mode', ['workspaceId', 'mode'])
@Index('idx_workspace_capabilities_capability', ['capabilityId'])
export class WorkspaceCapabilityEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'capability_id', type: 'uuid' })
  capabilityId!: string;

  @Column({ type: 'varchar', length: 16, default: CapabilityMode.ACTIVE })
  mode!: CapabilityMode;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  configuration!: Record<string, unknown>;

  @Column({ type: 'varchar', length: 16, default: WorkspaceCapabilitySource.PROFILE })
  source!: WorkspaceCapabilitySource;

  @ManyToOne(() => WorkspaceEntity, (workspace) => workspace.workspaceCapabilities, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => CapabilityEntity, (capability) => capability.workspaceCapabilities, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'capability_id' })
  capability!: CapabilityEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
