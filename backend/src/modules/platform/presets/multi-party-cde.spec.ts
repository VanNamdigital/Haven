import { describe, expect, it } from '@jest/globals';
import { deepCloneSchema, validatePresetSchema } from './preset-types';
import { ISO_19650_MULTI_PARTY_PRESET, VN_CONSTRUCTION_MULTI_PARTY_PRESET } from './seed/multi-party-cde.seed';
import { MULTI_PARTY_PRESETS } from '../../../migrations/data/multi-party-cde-v2.1.snapshot';
import { assertPartyReviewer, eligiblePartyReviewers } from '../workflow-runtime/approval-participants';

describe('multi-party CDE preset contracts', () => {
  it.each([ISO_19650_MULTI_PARTY_PRESET, VN_CONSTRUCTION_MULTI_PARTY_PRESET])('publishes valid, localized and frozen $key v2.1 data', preset => {
    expect(validatePresetSchema(preset.schema)).toEqual({ ok: true, schema: preset.schema });
    expect(MULTI_PARTY_PRESETS.find(row => row.key === preset.key)).toEqual(preset);
    expect(preset.schema.approvalWorkflows[0].steps[0].restrictToTaskTeam).toBe(true);
    expect(preset.schema.approvalWorkflows[1].steps.map(step => step.approverInformationRoles)).toEqual([['LEAD_APPOINTED_PARTY'], ['APPOINTING_PARTY']]);
    for (const path of ['name', 'description', 'metadataSchema.suitability.options.S1']) for (const locale of ['vi-VN', 'en', 'ru', 'zh-CN']) expect(preset.schema.i18n!.entries[path].translations[locale]).toBeTruthy();
  });
  it.each([
    (s: ReturnType<typeof deepCloneSchema>) => { s.lifecycleStates.transitions[0].to = 'missing'; },
    (s: ReturnType<typeof deepCloneSchema>) => { s.metadataSchema.push(s.metadataSchema[0]); },
    (s: ReturnType<typeof deepCloneSchema>) => { s.lifecycleStates.transitions[0].guards![0].config.keys = ['missing']; },
    (s: ReturnType<typeof deepCloneSchema>) => { s.lifecycleStates.transitions[0].guards!.find(g => g.type === 'approval_complete')!.config.workflowKey = 'missing'; },
    (s: ReturnType<typeof deepCloneSchema>) => { s.validationRules[0].pattern = '['; },
    (s: ReturnType<typeof deepCloneSchema>) => { s.approvalWorkflows[0].steps = []; },
  ])('rejects broken flow references before persistence', mutate => {
    const schema = deepCloneSchema(ISO_19650_MULTI_PARTY_PRESET.schema); mutate(schema);
    expect(validatePresetSchema(schema).ok).toBe(false);
  });
  it.each([null, [], { uiModules: [null] }, { lifecycleStates: { transitions: [null] } }])('returns validation errors for malformed input %p', input => {
    expect(validatePresetSchema(input).ok).toBe(false);
  });
  it('preserves legacy approval assignment without organization restrictions', async () => {
    expect(await eligiblePartyReviewers(undefined, 'project', { key: 's', name: 's', order: 1, mode: 'SERIAL' }, null)).toBeNull();
  });
  it('fails closed when organization responsibility cannot be verified', async () => {
    await expect(assertPartyReviewer(undefined, 'project', ISO_19650_MULTI_PARTY_PRESET.schema.approvalWorkflows[1].steps[0], null, 'reviewer')).rejects.toThrow();
  });
});
