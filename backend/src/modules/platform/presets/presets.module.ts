import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  MetadataSchemaEntity,
  PresetDefinitionEntity,
  WorkspaceEntity,
  WorkspacePresetBindingEntity,
} from '@entities/index';
import { PresetDefinitionService } from './preset-definition.service';
import { AuditModule } from '@modules/audit/audit.module';
import { CapabilitiesModule } from '@modules/capabilities/capabilities.module';
import { PresetBindingService } from './preset-binding.service';
import { PresetEngineResolver } from './preset-engine-resolver.service';
import { PresetIoService } from './preset-io.service';
import { PluginModuleAccessService } from './plugin-module-access.service';
import { PresetsController, WorkspacePresetController } from './presets.controller';

@Module({
  imports: [
    AuditModule,
    CapabilitiesModule,
    TypeOrmModule.forFeature([
      PresetDefinitionEntity,
      WorkspacePresetBindingEntity,
      MetadataSchemaEntity,
      WorkspaceEntity,
      FileEntity,
    ]),
  ],
  controllers: [PresetsController, WorkspacePresetController],
  providers: [
    PresetDefinitionService,
    PresetBindingService,
    PresetEngineResolver,
    PresetIoService,
    PluginModuleAccessService,
  ],
  exports: [
    PresetDefinitionService,
    PresetBindingService,
    PresetEngineResolver,
    PresetIoService,
    PluginModuleAccessService,
  ],
})
export class PresetsModule {}
