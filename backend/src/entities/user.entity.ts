import {
  BeforeInsert,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { WorkspaceMemberEntity } from './workspace-member.entity';
import { WorkspaceEntity } from './workspace.entity';
import { FavoriteEntity } from './favorite.entity';
import { AuditLogEntity } from './audit-log.entity';
import { UserSessionEntity } from './user-session.entity';
import { NotificationEntity } from './notification.entity';
import { UserAccountStatus } from './enums';

@Entity({ name: 'users' })
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ name: 'keycloak_id', type: 'varchar', length: 128 })
  keycloakId!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  preferences!: Record<string, unknown>;

  @Column({ type: 'varchar', length: 24, default: UserAccountStatus.ACTIVE })
  status!: UserAccountStatus;

  @Column({ name: 'locked_at', type: 'timestamptz', nullable: true })
  lockedAt!: Date | null;

  @Column({ name: 'deactivated_at', type: 'timestamptz', nullable: true })
  deactivatedAt!: Date | null;

  @Column({ name: 'storage_quota_bytes', type: 'bigint', default: '5368709120' })
  storageQuotaBytes!: string;

  @Column({ name: 'storage_used_bytes', type: 'bigint', default: '0' })
  storageUsedBytes!: string;

  @Column({ name: 'team_id', type: 'varchar', length: 128, nullable: true })
  teamId!: string | null;

  @Column({ name: 'team_quota_bytes', type: 'bigint', nullable: true })
  teamQuotaBytes!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany(() => WorkspaceMemberEntity, (membership) => membership.user)
  memberships!: WorkspaceMemberEntity[];

  @OneToMany(() => WorkspaceEntity, (workspace) => workspace.createdByUser)
  createdWorkspaces!: WorkspaceEntity[];

  @OneToMany(() => FavoriteEntity, (favorite) => favorite.user)
  favorites!: FavoriteEntity[];

  @OneToMany(() => AuditLogEntity, (audit) => audit.user)
  auditEntries!: AuditLogEntity[];

  @OneToMany(() => UserSessionEntity, (session) => session.user)
  sessions!: UserSessionEntity[];

  @OneToMany(() => NotificationEntity, (notification) => notification.user)
  notifications!: NotificationEntity[];

  @BeforeInsert()
  normalize(): void {
    this.email = this.email.toLowerCase();
  }
}
