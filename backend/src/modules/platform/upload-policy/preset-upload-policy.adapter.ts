import { Injectable } from '@nestjs/common';
import {
  UploadPolicyCheckInput,
  UploadPolicyCheckResult,
  UploadPolicyPort,
} from '@platform/ports/upload-policy.port';
import { PresetEngineResolver } from '../presets/preset-engine-resolver.service';
import { RuleValidatorEngine } from '../rules/rule-validator-engine';

/**
 * Bridges Drive Core uploads to the Preset RuleValidatorEngine without
 * files/ importing platform/presets or platform/rules.
 */
@Injectable()
export class PresetUploadPolicyAdapter implements UploadPolicyPort {
  constructor(
    private readonly resolver: PresetEngineResolver,
    private readonly ruleEngine: RuleValidatorEngine,
  ) {}

  async check(input: UploadPolicyCheckInput): Promise<UploadPolicyCheckResult> {
    const preset = await this.resolver.resolve(input.workspaceId);
    if (!preset.validationRules || preset.validationRules.length === 0) {
      return { ok: true, violations: [] };
    }
    return this.ruleEngine.validate(
      {
        resourceType: 'FILE',
        action: input.action ?? 'create',
        fileName: input.fileName,
        extension: input.extension,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        metadata: input.metadata ?? {},
        actorId: input.actorId,
        workspaceId: input.workspaceId,
      },
      preset.validationRules,
    );
  }
}
