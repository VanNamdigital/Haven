import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { WorkspaceEntity } from './workspace.entity';

export type MetadataFieldType =
  | 'text' | 'number' | 'select' | 'multi_select'
  | 'date' | 'user' | 'file_ref' | 'checkbox';

export type MetadataFieldSource = 'WORKSPACE' | 'PRESET' | 'OVERRIDE';

@Entity({ name: 'metadata_schemas' })
@Unique('uq_metadata_schema_ws_key', ['workspaceId', 'fieldKey'])
@Index(['workspaceId'])
export class MetadataSchemaEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  /** Nullable — set when the field comes from a bound Preset pack */
  @Column({ name: 'preset_binding_id', type: 'uuid', nullable: true })
  presetBindingId!: string | null;

  @Column({ name: 'field_key', type: 'varchar', length: 128 })
  fieldKey!: string;

  @Column({ name: 'field_label', type: 'varchar', length: 255 })
  fieldLabel!: string;

  @Column({ name: 'field_type', type: 'varchar', length: 32 })
  fieldType!: MetadataFieldType;

  @Column({ type: 'boolean', default: false })
  required!: boolean;

  /** Type-specific config: options[], min, max, pattern, placeholder, unit, userRoleFilter… */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config!: Record<string, unknown>;

  @Column({ name: 'display_order', type: 'int', default: 0 })
  displayOrder!: number;

  @Column({ name: 'searchable', type: 'boolean', default: true })
  searchable!: boolean;

  @Column({ name: 'ai_hint', type: 'varchar', length: 512, nullable: true })
  aiHint!: string | null;

  @Column({ type: 'varchar', length: 32, default: 'WORKSPACE' })
  source!: MetadataFieldSource;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
