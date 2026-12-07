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
import { Permission } from '@common/decorators/permissions.decorator';
import { SpecialAccessStatus, SpecialAccessTargetType } from './enums';
import { UserEntity } from './user.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'special_access_requests' })
@Index(['status', 'expiresAt'])
@Index(['targetUserId', 'status'])
@Index(['targetWorkspaceId', 'status'])
export class SpecialAccessRequestEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'requester_id', type: 'uuid' })
  requesterId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'requester_id' })
  requester!: UserEntity;

  @Column({ name: 'approver_id', type: 'uuid', nullable: true })
  approverId!: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'approver_id' })
  approver!: UserEntity | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy!: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'revoked_by' })
  revokedByUser!: UserEntity | null;

  @Column({ name: 'target_type', type: 'varchar', length: 24 })
  targetType!: SpecialAccessTargetType;

  @Column({ name: 'target_user_id', type: 'uuid', nullable: true })
  targetUserId!: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_user_id' })
  targetUser!: UserEntity | null;

  @Column({ name: 'target_workspace_id', type: 'uuid', nullable: true })
  targetWorkspaceId!: string | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_workspace_id' })
  targetWorkspace!: WorkspaceEntity | null;

  @Column({ type: 'text', array: true, default: '{}' })
  permissions!: Permission[];

  @Column({ type: 'varchar', length: 24, default: SpecialAccessStatus.REQUESTED })
  status!: SpecialAccessStatus;

  @Column({ name: 'request_reason', type: 'varchar', length: 1000 })
  requestReason!: string;

  @Column({ name: 'approval_reason', type: 'varchar', length: 1000, nullable: true })
  approvalReason!: string | null;

  @Column({ name: 'revoke_reason', type: 'varchar', length: 1000, nullable: true })
  revokeReason!: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt!: Date | null;

  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  approvedAt!: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  lastUsedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
