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
import { WorkspaceEntity } from './workspace.entity';
import { UserEntity } from './user.entity';
import { TransmittalDocumentEntity } from './transmittal-document.entity';
import { TransmittalRecipientEntity } from './transmittal-recipient.entity';
import { TransmittalReviewEntity } from './transmittal-review.entity';
import { TransmittalCommentEntity } from './transmittal-comment.entity';
import { TransmittalAttachmentEntity } from './transmittal-attachment.entity';
import {
  TransmittalType,
  TransmittalPurpose,
  TransmittalPriority,
  TransmittalStatus,
  TransmittalConfidentiality,
} from './enums';

@Entity({ name: 'transmittals' })
@Index(['workspaceId', 'status'])
@Index(['workspaceId', 'transmittalNumber'])
@Index(['transmittalNumber'], { unique: true })
export class TransmittalEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'transmittal_number', type: 'varchar', length: 128 })
  transmittalNumber!: string;

  @Column({ type: 'varchar', length: 512 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 32 })
  type!: TransmittalType;

  @Column({ type: 'varchar', length: 32 })
  purpose!: TransmittalPurpose;

  @Column({ type: 'varchar', length: 16, default: TransmittalPriority.NORMAL })
  priority!: TransmittalPriority;

  @Column({ type: 'varchar', length: 32, default: TransmittalStatus.DRAFT })
  status!: TransmittalStatus;

  @Column({ type: 'varchar', length: 24, default: TransmittalConfidentiality.INTERNAL })
  confidentiality!: TransmittalConfidentiality;

  @Column({ name: 'sender_org_name', type: 'varchar', length: 255, nullable: true })
  senderOrgName!: string | null;

  @Column({ name: 'sender_user_id', type: 'uuid', nullable: true })
  senderUserId!: string | null;

  @Column({ name: 'recipient_org_name', type: 'varchar', length: 255, nullable: true })
  recipientOrgName!: string | null;

  @Column({ name: 'workflow_instance_id', type: 'uuid', nullable: true })
  workflowInstanceId!: string | null;

  @Column({ name: 'response_due_date', type: 'timestamptz', nullable: true })
  responseDueDate!: Date | null;

  @Column({ name: 'sent_date', type: 'timestamptz', nullable: true })
  sentDate!: Date | null;

  @Column({ name: 'closed_date', type: 'timestamptz', nullable: true })
  closedDate!: Date | null;

  @Column({ name: 'previous_transmittal_id', type: 'uuid', nullable: true })
  previousTransmittalId!: string | null;

  @Column({ name: 'superseded_by_id', type: 'uuid', nullable: true })
  supersededById!: string | null;

  @Column({ name: 'recall_reason', type: 'text', nullable: true })
  recallReason!: string | null;

  @Column({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason!: string | null;

  @Column({ name: 'reference_number', type: 'varchar', length: 255, nullable: true })
  referenceNumber!: string | null;

  @Column({ name: 'contract_package', type: 'varchar', length: 255, nullable: true })
  contractPackage!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  discipline!: string | null;

  @Column({ name: 'tags', type: 'text', array: true, default: '{}' })
  tags!: string[];

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sender_user_id' })
  senderUser!: UserEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'updated_by' })
  updatedByUser!: UserEntity | null;

  @ManyToOne(() => TransmittalEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'previous_transmittal_id' })
  previousTransmittal!: TransmittalEntity | null;

  @ManyToOne(() => TransmittalEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'superseded_by_id' })
  supersededBy!: TransmittalEntity | null;

  @OneToMany(() => TransmittalDocumentEntity, (doc) => doc.transmittal)
  documents!: TransmittalDocumentEntity[];

  @OneToMany(() => TransmittalRecipientEntity, (recipient) => recipient.transmittal)
  recipients!: TransmittalRecipientEntity[];

  @OneToMany(() => TransmittalReviewEntity, (review) => review.transmittal)
  reviews!: TransmittalReviewEntity[];

  @OneToMany(() => TransmittalCommentEntity, (comment) => comment.transmittal)
  comments!: TransmittalCommentEntity[];

  @OneToMany(() => TransmittalAttachmentEntity, (attachment) => attachment.transmittal)
  attachments!: TransmittalAttachmentEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
