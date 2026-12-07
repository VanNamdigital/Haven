import { describe, expect, it } from '@jest/globals';
import {
  deepCloneSchema,
  emptyPresetSchema,
  mergePresetSchema,
  validatePluginModuleConfig,
  validatePresetSchema,
} from './preset-types';
import { SIMPLE_DRIVE_PRESET_SCHEMA } from './seed/simple-drive.seed';
import { ISO_19650_CDE_PRESET_SCHEMA } from './seed/iso-19650-cde.seed';
import { VN_CONSTRUCTION_QD258_PRESET_SCHEMA } from './seed/vn-construction-qd258.seed';

describe('preset schema validator', () => {
  it('rejects a schema missing blocks', () => {
    const result = validatePresetSchema({ uiModules: [] });
    expect(result.ok).toBe(false);
  });

  it('accepts a complete five-block schema', () => {
    const result = validatePresetSchema(emptyPresetSchema());
    expect(result.ok).toBe(true);
  });
});

describe('plugin module config validation', () => {
  const schema = {
    type: 'object' as const,
    properties: {
      watermarkText: { type: 'string' as const },
      opacity: { type: 'integer' as const, enum: [25, 50, 75] },
    },
    required: ['watermarkText'],
    additionalProperties: false as const,
  };

  it('accepts valid data that follows the installed plugin schema', () => {
    expect(validatePluginModuleConfig('watermark', { watermarkText: 'CONFIDENTIAL', opacity: 50 }, schema)).toEqual([]);
  });

  it('rejects missing, mistyped, unsupported, and out-of-enum values', () => {
    expect(validatePluginModuleConfig('watermark', undefined, schema)).toContain(
      'uiModules.watermark.config.watermarkText is required',
    );
    expect(validatePluginModuleConfig('watermark', { opacity: 20, injected: true }, schema)).toEqual([
      'uiModules.watermark.config.watermarkText is required',
      'uiModules.watermark.config.injected is not supported',
      'uiModules.watermark.config.opacity is not an allowed value',
    ]);
    expect(validatePluginModuleConfig('watermark', { watermarkText: 10 }, schema)).toContain(
      'uiModules.watermark.config.watermarkText must be string',
    );
  });

  it('allows unresolved module configs only as plain JSON objects', () => {
    expect(validatePluginModuleConfig('not-installed', { retained: true })).toEqual([]);
    expect(validatePluginModuleConfig('not-installed', 'executable')).toContain(
      'uiModules.not-installed.config must be an object',
    );
  });
});

describe('seed packs', () => {
  it('simple_drive has zero validation rules', () => {
    expect(SIMPLE_DRIVE_PRESET_SCHEMA.validationRules).toHaveLength(0);
    expect(SIMPLE_DRIVE_PRESET_SCHEMA.metadataSchema).toHaveLength(0);
  });

  it('iso pack has expected states and a seven-field naming profile', () => {
    const keys = ISO_19650_CDE_PRESET_SCHEMA.lifecycleStates.states.map((s) => s.key);
    const namingRule = ISO_19650_CDE_PRESET_SCHEMA.validationRules.find((r) => r.key === 'iso_naming');
    expect(keys).toEqual(['wip', 'shared', 'published', 'archived']);
    expect(namingRule).toBeDefined();
    expect(new RegExp(namingRule!.pattern!).test('TEST-DSE-ZZ-00-DR-Z-0001.pdf')).toBe(true);
    expect(new RegExp(namingRule!.pattern!).test('XX-00-X00-XX-000-00.pdf')).toBe(false);
    expect((namingRule!.config?.namingFields as unknown[])).toHaveLength(7);
    expect(ISO_19650_CDE_PRESET_SCHEMA.validationRules.some((r) => r.kind === 'metadata')).toBe(false);
  });

  it('vn pack has Vietnamese field labels', () => {
    const labels = VN_CONSTRUCTION_QD258_PRESET_SCHEMA.metadataSchema.map((f) => f.label);
    expect(labels).toContain('Hạng mục');
    expect(labels).toContain('Gói thầu');
  });
});

describe('schema clone/merge', () => {
  it('deep clone does not share references', () => {
    const source = deepCloneSchema(ISO_19650_CDE_PRESET_SCHEMA);
    const clone = deepCloneSchema(source);
    clone.metadataSchema.push({
      key: 'x',
      label: 'X',
      type: 'text',
      required: false,
    });
    expect(source.metadataSchema).not.toHaveLength(clone.metadataSchema.length);
  });

  it('merge applies overrides', () => {
    const base = emptyPresetSchema();
    const merged = mergePresetSchema(base, {
      validationRules: [
        {
          key: 'r',
          label: 'R',
          kind: 'naming',
          severity: 'BLOCK',
          pattern: '^a$',
        },
      ],
    });
    expect(merged.validationRules).toHaveLength(1);
    expect(base.validationRules).toHaveLength(0);
  });
});
