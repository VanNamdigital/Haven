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
import { TransmittalEntity } from './transmittal.entity';
import { UserEntity } from './user.entity';
import { TransmittalRecipientType } from './enums';

@Entity({ name: 'transmittal_recipients' })
@Index(['transmittalId'])
@Index(['recipientUserId'])
@Unique('uq_transmittal_recipients_user', ['transmittalId', 'recipientUserId'])
export class TransmittalRecipientEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'transmittal_id', type: 'uuid' })
  transmittalId!: string;

  @Column({ name: 'recipient_type', type: 'varchar', length: 24 })
  recipientType!: TransmittalRecipientType;

  @Column({ name: 'recipient_user_id', type: 'uuid', nullable: true })
  recipientUserId!: string | null;

  @Column({ name: 'recipient_org_name', type: 'varchar', length: 255, nullable: true })
  recipientOrgName!: string | null;

  @Column({ name: 'recipient_email', type: 'varchar', length: 255, nullable: true })
  recipientEmail!: string | null;

  @Column({ name: 'is_primary', type: 'boolean', default: false })
  isPrimary!: boolean;

  @Column({ name: 'acknowledged_at', type: 'timestamptz', nullable: true })
  acknowledgedAt!: Date | null;

  @Column({ name: 'acknowledged_ip', type: 'varchar', length: 64, nullable: true })
  acknowledgedIp!: string | null;

  @Column({ name: 'opened_at', type: 'timestamptz', nullable: true })
  openedAt!: Date | null;

  @Column({ name: 'downloaded_at', type: 'timestamptz', nullable: true })
  downloadedAt!: Date | null;

  @ManyToOne(() => TransmittalEntity, (transmittal) => transmittal.recipients, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transmittal_id' })
  transmittal!: TransmittalEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'recipient_user_id' })
  recipientUser!: UserEntity | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
