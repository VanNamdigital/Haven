import { describe, expect, it } from '@jest/globals';
import { WorkflowRuntimeService } from './workflow-runtime.service';
import type { ResolvedPreset } from '../presets/preset-types';
import type { RuleValidatorEngine } from '../rules/rule-validator-engine';
import type { PresetEngineResolver } from '../presets/preset-engine-resolver.service';

function makePreset(): ResolvedPreset {
  return {
    bindingId: 'b1',
    presetId: 'p1',
    presetKey: 'test',
    presetSemver: '1.0.0',
    uiModules: [],
    lifecycleStates: [
      { key: 'draft', name: 'Draft', color: '#ccc' },
      { key: 'review', name: 'Review', color: '#0af' },
      { key: 'done', name: 'Done', color: '#0f0' },
    ],
    lifecycleTransitions: [
      {
        from: 'draft',
        to: 'review',
        guards: [{ type: 'metadata_required', config: { keys: ['owner'] } }],
        actions: ['notify'],
        slaHours: 24,
      },
      {
        from: 'review',
        to: 'done',
        guards: [{ type: 'approval_complete', config: {} }],
        actions: ['notify', 'increment_revision'],
      },
    ],
    metadataSchema: [],
    validationRules: [],
    approvalWorkflows: [],
    source: 'BOUND',
  };
}

function makeService(preset: ResolvedPreset): WorkflowRuntimeService {
  const resolver = {
    resolveForFile: async () => preset,
  } as unknown as PresetEngineResolver;
  const ruleEngine = {
    validate: async () => ({ ok: true, violations: [] }),
  } as unknown as RuleValidatorEngine;
  return new WorkflowRuntimeService(
    resolver,
    ruleEngine,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    { log: async () => undefined } as never,
  );
}

describe('WorkflowRuntimeService', () => {
  it('allows a valid transition and triggers actions', async () => {
    const service = makeService(makePreset());
    const result = await service.transitionWithPreset(
      {
        fileId: 'f1',
        fromState: 'draft',
        toState: 'review',
        actorId: 'u1',
        metadata: { owner: 'u2' },
      },
      makePreset(),
    );
    expect(result.allowed).toBe(true);
    expect(result.newFileStateKey).toBe('review');
    expect(result.actionsTriggered).toEqual(['notify']);
  });

  it('blocks when metadata_required guard fails', async () => {
    const service = makeService(makePreset());
    const result = await service.transitionWithPreset(
      {
        fileId: 'f1',
        fromState: 'draft',
        toState: 'review',
        actorId: 'u1',
        metadata: {},
      },
      makePreset(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations[0].code).toBe('GUARD_FAILED');
  });

  it('rejects unknown transitions', async () => {
    const service = makeService(makePreset());
    const result = await service.transitionWithPreset(
      {
        fileId: 'f1',
        fromState: 'draft',
        toState: 'done',
        actorId: 'u1',
        metadata: {},
      },
      makePreset(),
    );
    expect(result.allowed).toBe(false);
    expect(result.violations[0].code).toBe('TRANSITION_NOT_ALLOWED');
  });

  it('fails closed when approval completion has no checker result', async () => {
    const preset = makePreset();
    const service = makeService(preset);
    const result = await service.transitionWithPreset(
      { fileId: 'f1', fromState: 'review', toState: 'done', actorId: 'u1', metadata: {} },
      preset,
    );
    expect(result.allowed).toBe(false);
    expect(result.violations[0].code).toBe('APPROVAL_INCOMPLETE');
  });

  it('does not hard-code industry state enums', async () => {
    const service = makeService(makePreset());
    const custom: ResolvedPreset = {
      ...makePreset(),
      lifecycleStates: [
        { key: 'dang_lam', name: 'Đang làm', color: '#f90' },
        { key: 'cho_tvgs', name: 'Chờ TVGS', color: '#90c' },
      ],
      lifecycleTransitions: [
        { from: 'dang_lam', to: 'cho_tvgs', guards: [], actions: [] },
      ],
    };
    const result = await service.transitionWithPreset(
      {
        fileId: 'f1',
        fromState: 'dang_lam',
        toState: 'cho_tvgs',
        actorId: 'u1',
        metadata: {},
      },
      custom,
    );
    expect(result.allowed).toBe(true);
    expect(result.newFileStateKey).toBe('cho_tvgs');
  });
});
