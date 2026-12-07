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
import { TransmittalEntity } from './transmittal.entity';
import { TransmittalDocumentEntity } from './transmittal-document.entity';
import { UserEntity } from './user.entity';
import {
  TransmittalReviewType,
  TransmittalReviewStatus,
  TransmittalReviewResult,
} from './enums';

@Entity({ name: 'transmittal_reviews' })
@Index(['transmittalId'])
@Index(['reviewerId', 'status'])
export class TransmittalReviewEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'transmittal_id', type: 'uuid' })
  transmittalId!: string;

  @Column({ name: 'transmittal_document_id', type: 'uuid', nullable: true })
  transmittalDocumentId!: string | null;

  @Column({ name: 'reviewer_id', type: 'uuid' })
  reviewerId!: string;

  @Column({ name: 'review_type', type: 'varchar', length: 24, default: TransmittalReviewType.GENERAL })
  reviewType!: TransmittalReviewType;

  @Column({ type: 'varchar', length: 16, default: TransmittalReviewStatus.PENDING })
  status!: TransmittalReviewStatus;

  @Column({ type: 'varchar', length: 32, nullable: true })
  result!: TransmittalReviewResult | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @Column({ name: 'due_date', type: 'timestamptz', nullable: true })
  dueDate!: Date | null;

  @Column({ type: 'text', nullable: true })
  comment!: string | null;

  @Column({ name: 'checklist_responses', type: 'jsonb', default: () => "'{}'::jsonb" })
  checklistResponses!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => TransmittalEntity, (transmittal) => transmittal.reviews, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transmittal_id' })
  transmittal!: TransmittalEntity;

  @ManyToOne(() => TransmittalDocumentEntity, (doc) => doc.reviews, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transmittal_document_id' })
  transmittalDocument!: TransmittalDocumentEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reviewer_id' })
  reviewer!: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
