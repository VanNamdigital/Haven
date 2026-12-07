import { Module } from '@nestjs/common';
import { AuditModule } from '@modules/audit/audit.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { PresetsModule } from '../presets/presets.module';
import { InformationManagementController } from './information-management.controller';
import { InformationManagementService } from './information-management.service';
import { StorageModule } from '@modules/storage/storage.module';
import { ProjectDirectoryController } from './project-directory.controller';
import { ProjectDirectoryService } from './project-directory.service';

@Module({
  imports: [PresetsModule, WorkspacesModule, AuditModule, StorageModule],
  controllers: [InformationManagementController, ProjectDirectoryController],
  providers: [InformationManagementService, ProjectDirectoryService],
})
export class InformationManagementModule {}
