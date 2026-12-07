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
import { TransmittalDocumentEntity } from './transmittal-document.entity';
import { TransmittalReviewEntity } from './transmittal-review.entity';
import { TransmittalAttachmentEntity } from './transmittal-attachment.entity';
import { UserEntity } from './user.entity';
import {
  TransmittalCommentType,
  TransmittalCommentStatus,
  TransmittalPriority,
  TransmittalCommentSeverity,
} from './enums';

@Entity({ name: 'transmittal_comments' })
@Index(['transmittalId'])
@Index(['authorId'])
@Index(['parentCommentId'])
export class TransmittalCommentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'transmittal_id', type: 'uuid' })
  transmittalId!: string;

  @Column({ name: 'transmittal_document_id', type: 'uuid', nullable: true })
  transmittalDocumentId!: string | null;

  @Column({ name: 'review_id', type: 'uuid', nullable: true })
  reviewId!: string | null;

  @Column({ name: 'parent_comment_id', type: 'uuid', nullable: true })
  parentCommentId!: string | null;

  @Column({ name: 'author_id', type: 'uuid' })
  authorId!: string;

  @Column({ name: 'comment_type', type: 'varchar', length: 24, default: TransmittalCommentType.GENERAL })
  commentType!: TransmittalCommentType;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'varchar', length: 16, default: TransmittalCommentStatus.OPEN })
  status!: TransmittalCommentStatus;

  @Column({ type: 'varchar', length: 16, default: TransmittalPriority.NORMAL })
  priority!: TransmittalPriority;

  @Column({ type: 'varchar', length: 12, nullable: true })
  severity!: TransmittalCommentSeverity | null;

  @Column({ name: 'mentioned_user_ids', type: 'uuid', array: true, default: '{}' })
  mentionedUserIds!: string[];

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt!: Date | null;

  @Column({ name: 'resolved_by', type: 'uuid', nullable: true })
  resolvedBy!: string | null;

  @ManyToOne(() => TransmittalEntity, (transmittal) => transmittal.comments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transmittal_id' })
  transmittal!: TransmittalEntity;

  @ManyToOne(() => TransmittalDocumentEntity, (doc) => doc.comments, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'transmittal_document_id' })
  transmittalDocument!: TransmittalDocumentEntity | null;

  @ManyToOne(() => TransmittalReviewEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'review_id' })
  review!: TransmittalReviewEntity | null;

  @ManyToOne(() => TransmittalCommentEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'parent_comment_id' })
  parentComment!: TransmittalCommentEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'author_id' })
  author!: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'resolved_by' })
  resolvedByUser!: UserEntity | null;

  @OneToMany(() => TransmittalAttachmentEntity, (attachment) => attachment.comment)
  attachments!: TransmittalAttachmentEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
