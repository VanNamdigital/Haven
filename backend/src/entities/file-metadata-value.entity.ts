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
import { FileEntity } from './file.entity';
import { MetadataSchemaEntity } from './metadata-schema.entity';

@Entity({ name: 'file_metadata_values' })
@Unique('uq_file_meta_value', ['fileId', 'schemaFieldId'])
@Index(['fileId'])
@Index(['schemaFieldId'])
export class FileMetadataValueEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'schema_field_id', type: 'uuid' })
  schemaFieldId!: string;

  /** Only one of these columns is populated depending on fieldType */
  @Column({ name: 'value_text', type: 'text', nullable: true })
  valueText!: string | null;

  @Column({ name: 'value_number', type: 'numeric', nullable: true })
  valueNumber!: string | null;

  @Column({ name: 'value_date', type: 'timestamptz', nullable: true })
  valueDate!: Date | null;

  @Column({ name: 'value_user_id', type: 'uuid', nullable: true })
  valueUserId!: string | null;

  @Column({ name: 'value_json', type: 'jsonb', nullable: true })
  valueJson!: Record<string, unknown> | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => FileEntity, (file) => file.metadataValues, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => MetadataSchemaEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'schema_field_id' })
  schemaField!: MetadataSchemaEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
