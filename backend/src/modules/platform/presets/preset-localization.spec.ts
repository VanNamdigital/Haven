import { describe, expect, it } from '@jest/globals';
import type { Repository } from 'typeorm';
import type { FileEntity } from '@entities/file.entity';
import type { PresetBindingService } from './preset-binding.service';
import { PresetEngineResolver } from './preset-engine-resolver.service';
import { deepCloneSchema, mergePresetSchema, validatePresetSchema } from './preset-types';
import { ISO_19650_CDE_PRESET_SCHEMA } from './seed/iso-19650-cde.seed';
import { ISO_19650_CDE_LOCALIZATION } from './seed/iso-19650-cde.localization';
import { ISO_19650_CDE_LOCALIZATION as migrationLocalization } from '../../../migrations/data/iso-19650-cde-v2.0-i18n.snapshot';

describe('preset content localization', () => {
  it('provides four locales for every ISO metadata label, hint, naming segment and workflow step', () => {
    const entries = ISO_19650_CDE_LOCALIZATION.entries;
    expect(validatePresetSchema(ISO_19650_CDE_PRESET_SCHEMA).ok).toBe(true);
    expect(migrationLocalization).toEqual(ISO_19650_CDE_LOCALIZATION);
    for (const field of ISO_19650_CDE_PRESET_SCHEMA.metadataSchema) {
      expect(entries[`metadataSchema.${field.key}.label`].source).toBe(field.label);
      if (field.aiHint) expect(entries[`metadataSchema.${field.key}.aiHint`].source).toBe(field.aiHint);
    }
    for (const workflow of ISO_19650_CDE_PRESET_SCHEMA.approvalWorkflows) {
      expect(entries[`approvalWorkflows.${workflow.key}.name`].source).toBe(workflow.name);
      for (const step of workflow.steps) expect(entries[`approvalWorkflows.${workflow.key}.steps.${step.key}.name`].source).toBe(step.name);
    }
    for (const state of ISO_19650_CDE_PRESET_SCHEMA.lifecycleStates.states) expect(entries[`lifecycleStates.${state.key}.name`].source).toBe(state.name);
    for (const rule of ISO_19650_CDE_PRESET_SCHEMA.validationRules) {
      expect(entries[`validationRules.${rule.key}.label`].source).toBe(rule.label);
      if (rule.message) expect(entries[`validationRules.${rule.key}.message`].source).toBe(rule.message);
      for (const field of (rule.config?.namingFields ?? []) as Array<{ key: string; label: string }>) expect(entries[`validationRules.${rule.key}.namingFields.${field.key}.label`].source).toBe(field.label);
    }
    for (const entry of Object.values(entries)) {
      expect(Object.keys(entry.translations).sort()).toEqual(['en', 'ru', 'vi-VN', 'zh-CN']);
      expect(Object.values(entry.translations).every(text => text.trim().length > 0)).toBe(true);
    }
  });

  it.each([null, [], { entries: [] }, { entries: { name: { source: 1, translations: {} } } }, { entries: { name: { source: 'Name', translations: { en: false } } } }])('rejects invalid translation dictionaries: %j', i18n => {
    expect(validatePresetSchema({ ...ISO_19650_CDE_PRESET_SCHEMA, i18n }).ok).toBe(false);
  });

  it('clones and merges translations without mutating the published schema or dropping locale defaults', () => {
    const base = deepCloneSchema(ISO_19650_CDE_PRESET_SCHEMA);
    const before = JSON.stringify(base);
    const custom = { source: 'Project Code', translations: { 'vi-VN': 'Mã công trình riêng' } };
    const merged = mergePresetSchema(base, { i18n: { entries: { 'metadataSchema.project_code.label': custom } } });
    expect(merged.i18n?.defaultLocale).toBe(base.i18n?.defaultLocale);
    expect(merged.i18n?.entries['metadataSchema.project_code.label']).toEqual(custom);
    expect(merged.i18n?.entries['metadataSchema.originator.label']).toEqual(base.i18n?.entries['metadataSchema.originator.label']);
    merged.i18n!.entries['metadataSchema.originator.label'].translations.en = 'Changed';
    expect(JSON.stringify(base)).toBe(before);
    expect(mergePresetSchema(base, {}).i18n).toEqual(base.i18n);
  });

  it('overlays definition translations on old bindings while preserving contractual data and explicit workspace translations', async () => {
    const snapshot = deepCloneSchema(ISO_19650_CDE_PRESET_SCHEMA);
    delete snapshot.i18n;
    snapshot.metadataSchema[0].label = 'Nhãn riêng của dự án';
    const original = JSON.stringify(snapshot);
    const binding = { id: 'b', presetId: 'p', presetSemver: '2.0.0', schemaSnapshot: snapshot, overrides: {}, preset: { key: 'iso_19650_cde', schema: ISO_19650_CDE_PRESET_SCHEMA } };
    const resolver = new PresetEngineResolver({ getActiveBinding: async () => binding, resolveSchemaSnapshot: () => snapshot } as unknown as PresetBindingService, {} as Repository<FileEntity>);
    const resolved = await resolver.resolve('ws');
    expect(resolved.i18n).toEqual(ISO_19650_CDE_LOCALIZATION);
    expect(resolved.metadataSchema).toEqual(snapshot.metadataSchema);
    expect(resolved.lifecycleTransitions).toEqual(snapshot.lifecycleStates.transitions);
    expect(resolved.approvalWorkflows).toEqual(snapshot.approvalWorkflows);
    expect(JSON.stringify(snapshot)).toBe(original);
    snapshot.i18n = { entries: { 'metadataSchema.project_code.label': { source: 'Project Code', translations: { 'vi-VN': 'Mã riêng' } } } };
    resolver.invalidate('ws');
    expect((await resolver.resolve('ws')).i18n?.entries['metadataSchema.project_code.label'].translations['vi-VN']).toBe('Mã riêng');
  });
});
