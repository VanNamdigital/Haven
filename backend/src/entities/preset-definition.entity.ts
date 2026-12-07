import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from './user.entity';
import { WorkspacePresetBindingEntity } from './workspace-preset-binding.entity';
import type { PresetSchema, PresetStatus } from '@modules/platform/presets/preset-types';

@Entity({ name: 'preset_definitions' })
@Unique('uq_preset_definitions_key_semver', ['key', 'semver'])
@Index(['status'])
export class PresetDefinitionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Stable machine key: 'simple_drive' | 'iso_19650_cde' | 'vn_construction_qd258' | 'org_custom_*' */
  @Column({ type: 'varchar', length: 128 })
  key!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  /** Semver string, e.g. '1.2.0'. Schema edits create a new row; old bindings keep old id. */
  @Column({ type: 'varchar', length: 32 })
  semver!: string;

  /** Full 5-block schema — validated by validatePresetSchema before save */
  @Column({ type: 'jsonb' })
  schema!: PresetSchema;

  @Column({ type: 'varchar', length: 24, default: 'DRAFT' })
  status!: PresetStatus;

  @Column({ name: 'cloned_from_id', type: 'uuid', nullable: true })
  clonedFromId!: string | null;

  @Column({ name: 'is_system', type: 'boolean', default: false })
  isSystem!: boolean;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity | null;

  @ManyToOne(() => PresetDefinitionEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'cloned_from_id' })
  clonedFrom!: PresetDefinitionEntity | null;

  @OneToMany(() => WorkspacePresetBindingEntity, (b) => b.preset)
  bindings!: WorkspacePresetBindingEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
