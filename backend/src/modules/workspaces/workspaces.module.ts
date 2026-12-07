import { WorkspaceQueryService } from './services/workspace-query.service';
import { WorkspacePolicyService } from './services/workspace-policy.service';
import { WorkspaceCrudService } from './services/workspace-crud.service';
import { WorkspaceQuotaService } from './services/workspace-quota.service';
import { WorkspaceMembersService } from './services/workspace-members.service';
import { WorkspaceRolesService } from './services/workspace-roles.service';
import { WorkspaceTransferService } from './services/workspace-transfer.service';
import { ResourceWorkspaceModule } from '@common/resource-workspace/resource-workspace.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkspaceEntity } from '@entities/workspace.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { WorkspacePresetBindingEntity, PresetDefinitionEntity } from '@entities/index';
import { UserEntity } from '@entities/user.entity';
import { FolderEntity } from '@entities/folder.entity';
import {
  AuditLogEntity,
  FileAclEntity,
  FileEntity,
  FileVersionEntity,
  PublicLinkEntity,
  ShareEntity,
  SpecialAccessRequestEntity,
} from '@entities/index';
import { WorkspaceCustomRoleEntity } from '@entities/workspace-custom-role.entity';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';
import { WorkspaceAccessService } from './workspace-access.service';
import { AuditModule } from '@modules/audit/audit.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';

@Module({
  imports: [
    ResourceWorkspaceModule,
    TypeOrmModule.forFeature([
      WorkspaceEntity,
      WorkspacePresetBindingEntity,
      PresetDefinitionEntity,
      WorkspaceCustomRoleEntity,
      WorkspaceMemberEntity,
      UserEntity,
      FolderEntity,
      FileAclEntity,
      FileEntity,
      FileVersionEntity,
      AuditLogEntity,
      ShareEntity,
      PublicLinkEntity,
      SpecialAccessRequestEntity,
    ]),
    AuditModule,
    StoragePoolsModule,
  ],
  controllers: [WorkspacesController],
  providers: [WorkspacesService, WorkspaceAccessService, WorkspaceQueryService, WorkspacePolicyService, WorkspaceCrudService, WorkspaceQuotaService, WorkspaceMembersService, WorkspaceRolesService, WorkspaceTransferService],
  exports: [WorkspacesService, WorkspaceAccessService],
})
export class WorkspacesModule {}
