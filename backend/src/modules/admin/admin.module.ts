import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import {
  SpecialAccessRequestEntity,
  UserEntity,
  WorkspaceEntity,
  WorkspaceMemberEntity,
  UserSessionEntity,
  AuditLogEntity,
  FileEntity,
  FileVersionEntity,
  StoragePoolEntity,
  SystemSettingsEntity,
} from '@entities/index'
import { AuditModule } from '@modules/audit/audit.module'
import { UsersModule } from '@modules/users/users.module'
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module'
import { StorageModule } from '@modules/storage/storage.module'
import { JobsModule } from '@modules/jobs/jobs.module'
import { AdminController } from './admin.controller'
import { AdminGovernanceService } from './admin-governance.service'
import { DrReportsService } from './dr-reports.service'
import { AdminUserService } from './admin-user.service'
import { AdminWorkspaceService } from './admin-workspace.service'
import { AdminQuotaService } from './admin-quota.service'
import { AdminPolicyService } from './admin-policy.service'
import { AdminAntivirusService } from './admin-antivirus.service'
import { QuarantineCleanupModule } from '@modules/files/quarantine-cleanup.module'
import { PluginReleasesService } from './plugin-releases.service'
import { PluginReleasesController } from './plugin-releases.controller'
import { PluginBuildsService } from './plugin-builds.service'
import { PluginBuildsController } from './plugin-builds.controller'
import { OperationsController } from './operations.controller'
import { ReconciliationController } from './reconciliation.controller'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SpecialAccessRequestEntity,
      UserEntity,
      WorkspaceEntity,
      WorkspaceMemberEntity,
      UserSessionEntity,
      AuditLogEntity,
      FileEntity,
      FileVersionEntity,
      StoragePoolEntity,
      SystemSettingsEntity,
    ]),
    AuditModule,
    UsersModule,
    StoragePoolsModule,
    StorageModule,
    JobsModule,
    QuarantineCleanupModule,
  ],
  controllers: [AdminController, OperationsController, ReconciliationController, PluginReleasesController, PluginBuildsController],
  providers: [
    PluginReleasesService,
    PluginBuildsService,
    AdminGovernanceService,
    DrReportsService,
    AdminUserService,
    AdminWorkspaceService,
    AdminQuotaService,
    AdminPolicyService,
    AdminAntivirusService,
  ],
  exports: [AdminGovernanceService],
})
export class AdminModule {}
