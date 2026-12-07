import { Module } from '@nestjs/common';
import { UPLOAD_POLICY_PORT } from '@platform/ports/upload-policy.port';
import { PresetsModule } from '../presets/presets.module';
import { RulesModule } from '../rules/rules.module';
import { PresetUploadPolicyAdapter } from './preset-upload-policy.adapter';

/**
 * Neutral façade so Drive Core can validate uploads without importing
 * platform/presets or platform/rules (see arch-guard.ts).
 */
@Module({
  imports: [PresetsModule, RulesModule],
  providers: [
    PresetUploadPolicyAdapter,
    { provide: UPLOAD_POLICY_PORT, useExisting: PresetUploadPolicyAdapter },
  ],
  exports: [UPLOAD_POLICY_PORT],
})
export class UploadPolicyModule {}
