import { Module } from '@nestjs/common';
import { MetadataSchemaModule } from './metadata-schema/metadata-schema.module';
import { PresetsModule } from './presets/presets.module';
import { RulesModule } from './rules/rules.module';
import { WorkflowRuntimeModule } from './workflow-runtime/workflow-runtime.module';
import { UploadPolicyModule } from './upload-policy/upload-policy.module';
import { UniversalSearchModule } from './search/search.module';
import { pluginModules } from '../../generated/plugins.registry';
import { FilePolicyModule } from './information-management/file-policy.module';
import { InformationManagementModule } from './information-management/information-management.module';

/**
 * Platform layer aggregator (Layer 3). Drive Core must never import from
 * `modules/platform/presets` or `modules/platform/rules`.
 */
@Module({
  imports: [
    MetadataSchemaModule,
    PresetsModule,
    RulesModule,
    WorkflowRuntimeModule,
    UploadPolicyModule,
    UniversalSearchModule,
    FilePolicyModule,
    InformationManagementModule,
    ...pluginModules,
  ],
  exports: [
    MetadataSchemaModule,
    PresetsModule,
    RulesModule,
    WorkflowRuntimeModule,
    UploadPolicyModule,
    UniversalSearchModule,
  ],
})
export class PlatformModule {}
