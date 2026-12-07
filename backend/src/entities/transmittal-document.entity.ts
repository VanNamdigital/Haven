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
import { TransmittalEntity } from './transmittal.entity';
import { FileEntity } from './file.entity';
import { FileVersionEntity } from './file-version.entity';
import { UserEntity } from './user.entity';
import { TransmittalReviewEntity } from './transmittal-review.entity';
import { TransmittalCommentEntity } from './transmittal-comment.entity';
import {
  RequiredResponse,
  TransmittalDocumentApprovalStatus,
} from './enums';

@Entity({ name: 'transmittal_documents' })
@Index(['transmittalId'])
@Index(['fileId'])
export class TransmittalDocumentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'transmittal_id', type: 'uuid' })
  transmittalId!: string;

  @Column({ name: 'file_id', type: 'uuid' })
  fileId!: string;

  @Column({ name: 'file_version_id', type: 'uuid', nullable: true })
  fileVersionId!: string | null;

  /** Frozen file name at issue time (survives later renames) */
  @Column({ name: 'pinned_file_name', type: 'varchar', length: 255, nullable: true })
  pinnedFileName!: string | null;

  /** Frozen size at issue time */
  @Column({ name: 'pinned_size_bytes', type: 'bigint', nullable: true })
  pinnedSizeBytes!: string | null;

  /** Supersede pointer — historical rows are never rewritten */
  @Column({ name: 'superseded_by_item_id', type: 'uuid', nullable: true })
  supersededByItemId!: string | null;

  @Column({ name: 'document_code', type: 'varchar', length: 128, nullable: true })
  documentCode!: string | null;

  @Column({ name: 'purpose_of_issue', type: 'varchar', length: 128, nullable: true })
  purposeOfIssue!: string | null;

  @Column({ name: 'required_response', type: 'varchar', length: 32, default: RequiredResponse.REVIEW_AND_APPROVE })
  requiredResponse!: RequiredResponse;

  @Column({ name: 'reviewer_id', type: 'uuid', nullable: true })
  reviewerId!: string | null;

  @Column({ name: 'review_due_date', type: 'timestamptz', nullable: true })
  reviewDueDate!: Date | null;

  @Column({ name: 'approval_status', type: 'varchar', length: 32, default: TransmittalDocumentApprovalStatus.PENDING })
  approvalStatus!: TransmittalDocumentApprovalStatus;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => TransmittalEntity, (transmittal) => transmittal.documents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transmittal_id' })
  transmittal!: TransmittalEntity;

  @ManyToOne(() => FileEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'file_id' })
  file!: FileEntity;

  @ManyToOne(() => FileVersionEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'file_version_id' })
  fileVersion!: FileVersionEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reviewer_id' })
  reviewer!: UserEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @OneToMany(() => TransmittalReviewEntity, (review) => review.transmittalDocument)
  reviews!: TransmittalReviewEntity[];

  @OneToMany(() => TransmittalCommentEntity, (comment) => comment.transmittalDocument)
  comments!: TransmittalCommentEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
