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
import { WorkspaceEntity } from './workspace.entity';
import { PresetDefinitionEntity } from './preset-definition.entity';
import type { PresetBindingSource, PresetSchema } from '@modules/platform/presets/preset-types';

@Entity({ name: 'workspace_preset_bindings' })
@Index(['workspaceId', 'isActive'])
@Index(['presetId'])
export class WorkspacePresetBindingEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'preset_id', type: 'uuid' })
  presetId!: string;

  /** Frozen copy of semver at bind time — historical integrity */
  @Column({ name: 'preset_semver', type: 'varchar', length: 32 })
  presetSemver!: string;

  /** Frozen copy of the 5-block schema at bind time */
  @Column({ name: 'schema_snapshot', type: 'jsonb' })
  schemaSnapshot!: PresetSchema;

  /** Workspace-local overrides — shallow-merged over schemaSnapshot at resolve time */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  overrides!: Record<string, unknown>;

  @Column({ type: 'varchar', length: 32, default: 'CUSTOM' })
  source!: PresetBindingSource;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'bound_by', type: 'uuid', nullable: true })
  boundBy!: string | null;

  @Column({ name: 'bound_at', type: 'timestamptz', default: () => 'now()' })
  boundAt!: Date;

  @Column({ name: 'unbound_at', type: 'timestamptz', nullable: true })
  unboundAt!: Date | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => PresetDefinitionEntity, (p) => p.bindings, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'preset_id' })
  preset!: PresetDefinitionEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
