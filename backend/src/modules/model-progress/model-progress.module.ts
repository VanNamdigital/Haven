import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FileVersionEntity,
  ModelObjectSetEntity,
  ModelProgressEventEntity,
  ModelProgressSnapshotEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { ModelProgressController } from './model-progress.controller';
import { ModelProgressService } from './model-progress.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ModelObjectSetEntity,
      ModelProgressEventEntity,
      ModelProgressSnapshotEntity,
      FileEntity,
      FileVersionEntity,
    ]),
    WorkspacesModule,
    AuditModule,
  ],
  controllers: [ModelProgressController],
  providers: [ModelProgressService],
  exports: [ModelProgressService],
})
export class ModelProgressModule {}
