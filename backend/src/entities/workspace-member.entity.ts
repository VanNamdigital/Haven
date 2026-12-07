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
import { WorkspaceEntity } from './workspace.entity';
import { UserEntity } from './user.entity';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { WorkspaceCustomRoleEntity } from './workspace-custom-role.entity';

@Entity({ name: 'workspace_members' })
@Unique('uq_workspace_user', ['workspaceId', 'userId'])
@Index(['workspaceId', 'role'])
export class WorkspaceMemberEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 24 })
  role!: WorkspaceRole;

  @Column({ name: 'custom_role_id', type: 'uuid', nullable: true })
  customRoleId!: string | null;

  @ManyToOne(() => WorkspaceEntity, (workspace) => workspace.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => UserEntity, (user) => user.memberships, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: UserEntity;

  @ManyToOne(() => WorkspaceCustomRoleEntity, (customRole) => customRole.members, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'custom_role_id' })
  customRole!: WorkspaceCustomRoleEntity | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
