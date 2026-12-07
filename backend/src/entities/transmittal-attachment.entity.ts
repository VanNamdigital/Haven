import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TransmittalEntity } from './transmittal.entity';
import { TransmittalCommentEntity } from './transmittal-comment.entity';
import { UserEntity } from './user.entity';

@Entity({ name: 'transmittal_attachments' })
export class TransmittalAttachmentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'transmittal_id', type: 'uuid', nullable: true })
  transmittalId!: string | null;

  @Column({ name: 'comment_id', type: 'uuid', nullable: true })
  commentId!: string | null;

  @Column({ name: 'file_name', type: 'varchar', length: 512 })
  fileName!: string;

  @Column({ name: 'storage_key', type: 'varchar', length: 512 })
  storageKey!: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 255, nullable: true })
  mimeType!: string | null;

  @Column({ name: 'size_bytes', type: 'bigint', nullable: true })
  sizeBytes!: number | null;

  @Column({ name: 'uploaded_by', type: 'uuid', nullable: true })
  uploadedBy!: string | null;

  @ManyToOne(() => TransmittalEntity, (transmittal) => transmittal.attachments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transmittal_id' })
  transmittal!: TransmittalEntity | null;

  @ManyToOne(() => TransmittalCommentEntity, (comment) => comment.attachments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'comment_id' })
  comment!: TransmittalCommentEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'uploaded_by' })
  uploadedByUser!: UserEntity | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
