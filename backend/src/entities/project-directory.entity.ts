import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { InformationRole } from '@modules/platform/presets/preset-contract-validation';

@Entity('project_organizations')
@Unique(['workspaceId', 'code'])
export class ProjectOrganizationEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ length: 64 }) code!: string;
  @Column({ length: 255 }) name!: string;
  @Column({ name: 'project_role', length: 128 }) projectRole!: string;
  @Column({ name: 'information_role', type: 'varchar', length: 32, nullable: true }) informationRole!: InformationRole | null;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt!: Date;
}

@Entity('project_teams')
@Unique(['workspaceId', 'code'])
@Index(['workspaceId', 'organizationId'])
export class ProjectTeamEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId!: string;
  @Column({ length: 64 }) code!: string;
  @Column({ length: 255 }) name!: string;
  @Column({ length: 128 }) discipline!: string;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt!: Date;
}

@Entity('project_team_members')
@Unique(['teamId', 'userId'])
export class ProjectTeamMemberEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'team_id', type: 'uuid' }) teamId!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
}
