import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { FileEntity } from './file.entity';

@Entity({ name: 'file_metadata' })
@Unique('uq_file_metadata_file', ['fileId'])
export class FileMetadataEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'custom_metadata', type: 'jsonb', default: () => "'{}'::jsonb" })
  customMetadata!: Record<string, unknown>;

  @Column({ name: 'extracted_text', type: 'text', default: '' })
  extractedText!: string;

  @Column({ name: 'document_metadata', type: 'jsonb', default: () => "'{}'::jsonb" })
  documentMetadata!: Record<string, unknown>;

  @ManyToOne(() => FileEntity, (file) => file.metadataEntries, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}