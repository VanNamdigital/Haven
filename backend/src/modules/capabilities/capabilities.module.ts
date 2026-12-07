import { ResourceWorkspaceModule } from '@common/resource-workspace/resource-workspace.module';
import { CAPABILITY_ACCESS_PORT } from '@common/ports/capability-access.port';
import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '@modules/audit/audit.module';
import {
  CapabilityEntity,
  FileEntity,
  FileVersionEntity,
  FolderEntity,
  ShareEntity,
  PublicLinkEntity,
  WorkspaceCapabilityEntity,
  WorkspaceEntity,
} from '@entities/index';
import { CapabilitiesController } from './capabilities.controller';
import { CapabilityWorkspaceResolver } from './capability-workspace-resolver.service';
import { CapabilityRolloutService } from './capability-rollout.service';
import { CapabilitiesService } from './capabilities.service';
import { WorkspaceCapabilityResponseInterceptor } from './workspace-capability-response.interceptor';

@Global()
@Module({
  imports: [
    ResourceWorkspaceModule,
    TypeOrmModule.forFeature([
      CapabilityEntity,
      WorkspaceCapabilityEntity,
      WorkspaceEntity,
      FileEntity,
      FileVersionEntity,
      FolderEntity,
      ShareEntity,
      PublicLinkEntity,
    ]),
    AuditModule,
  ],
  controllers: [CapabilitiesController],
  providers: [
    CapabilitiesService,
    CapabilityWorkspaceResolver,
    CapabilityRolloutService,
    { provide: CAPABILITY_ACCESS_PORT, useExisting: CapabilitiesService },
    {
      provide: APP_INTERCEPTOR,
      useClass: WorkspaceCapabilityResponseInterceptor,
    },
  ],
  exports: [
    CapabilitiesService,
    CapabilityWorkspaceResolver,
    CapabilityRolloutService,
    ResourceWorkspaceModule,
    CAPABILITY_ACCESS_PORT,
  ],
})
export class CapabilitiesModule {}
