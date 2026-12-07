import { expect, test } from '@playwright/test';
import {
  evaluateCapabilityAction,
  FILE_MANAGER_BUSINESS_ACTIONS,
  filterAvailableActions,
  type CapabilityActionContext,
  type CapabilityActionDefinition,
} from '../src/capabilities/actionRegistry';
import {
  createCapabilityMap,
  createLegacyCapabilityFallback,
  createRolloutDisabledLegacyCapabilities,
  isCapabilityRolloutEnabled,
} from '../src/capabilities/capabilityTypes';

const START_WORKFLOW: CapabilityActionDefinition<string> = {
  id: 'start-workflow',
  capability: 'workflow',
  operation: 'WRITE',
  permissions: 'workflow_manage',
  selection: { min: 1, max: 1 },
};

function contextFor(mode: 'ACTIVE' | 'READ_ONLY' | 'DISABLED'): CapabilityActionContext<string> {
  return {
    capabilities: createCapabilityMap('DISABLED', { workflow: mode }),
    permissions: ['workflow_manage'],
    selection: ['file-version-1'],
  };
}

test('capability action registry gates active, read-only, and disabled actions', () => {
  const active = contextFor('ACTIVE');
  expect(filterAvailableActions([START_WORKFLOW], active)).toEqual([START_WORKFLOW]);

  expect(evaluateCapabilityAction(START_WORKFLOW, contextFor('READ_ONLY'))).toEqual({
    available: false,
    reason: 'capability-read-only',
  });
  expect(evaluateCapabilityAction(START_WORKFLOW, contextFor('DISABLED'))).toEqual({
    available: false,
    reason: 'capability-disabled',
  });
});

test('capability action registry also requires permission, selection, and local availability', () => {
  const active = contextFor('ACTIVE');
  expect(evaluateCapabilityAction(START_WORKFLOW, { ...active, permissions: [] })).toEqual({
    available: false,
    reason: 'permission-denied',
  });
  expect(evaluateCapabilityAction(START_WORKFLOW, { ...active, selection: [] })).toEqual({
    available: false,
    reason: 'selection-unavailable',
  });

  const unavailableAction: CapabilityActionDefinition<string> = {
    ...START_WORKFLOW,
    availability: () => false,
  };
  expect(evaluateCapabilityAction(unavailableAction, active)).toEqual({
    available: false,
    reason: 'unavailable',
  });
});

test('capability API fallback keeps Drive available but does not expose unknown business actions', () => {
  const fallback = createLegacyCapabilityFallback('workspace-1');

  expect(fallback.source).toBe('fallback');
  expect(fallback.capabilities.files.mode).toBe('ACTIVE');
  expect(fallback.capabilities.sharing.mode).toBe('ACTIVE');
  expect(fallback.capabilities.workflow.mode).toBe('DISABLED');
  expect(evaluateCapabilityAction(START_WORKFLOW, {
    capabilities: fallback.capabilities,
    permissions: ['workflow_manage'],
    selection: ['file-version-1'],
  })).toEqual({
    available: false,
    reason: 'capability-disabled',
  });
});

test('rollout-disabled workspace preserves legacy actions until backend enforcement is enabled', () => {
  const legacy = createRolloutDisabledLegacyCapabilities('workspace-1');

  expect(legacy.source).toBe('legacy');
  expect(legacy.rollout).toEqual({ enabled: false, scope: 'disabled' });
  expect(legacy.capabilities.workflow.mode).toBe('ACTIVE');
  expect(legacy.capabilities.transmittal.mode).toBe('ACTIVE');
  expect(legacy.capabilities.handover.mode).toBe('DISABLED');
  expect(isCapabilityRolloutEnabled(legacy)).toBe(false);
  expect(isCapabilityRolloutEnabled({ rollout: { enabled: true, scope: 'workspace_allowlist' } })).toBe(true);
  expect(isCapabilityRolloutEnabled({ rollout: null })).toBe(false);
});

test('FileManager business actions combine profile mode, permissions, selection, and file availability', () => {
  const capabilities = createCapabilityMap('DISABLED', {
    workflow: 'ACTIVE',
    transmittal: 'ACTIVE',
    issues: 'ACTIVE',
  });
  const cleanCurrentFile = {
    currentVersionId: 'version-1',
    antivirusScanStatus: 'clean',
    isDeleted: false,
  };

  expect(
    filterAvailableActions(FILE_MANAGER_BUSINESS_ACTIONS, {
      capabilities,
      permissions: ['edit', 'issue_manage'],
      selection: [cleanCurrentFile],
    }).map((action) => action.id),
  ).toEqual([
    'start-workflow',
    'create-transmittal',
    'create-issue',
  ]);

  expect(
    filterAvailableActions(FILE_MANAGER_BUSINESS_ACTIONS, {
      capabilities,
      permissions: ['edit', 'issue_manage'],
      selection: [{ ...cleanCurrentFile, antivirusScanStatus: 'pending' }],
    }).map((action) => action.id),
  ).toEqual(['create-issue']);

  const readOnly = createCapabilityMap('DISABLED', {
    workflow: 'READ_ONLY',
    transmittal: 'READ_ONLY',
    issues: 'READ_ONLY',
  });
  expect(
    filterAvailableActions(FILE_MANAGER_BUSINESS_ACTIONS, {
      capabilities: readOnly,
      permissions: ['edit', 'issue_manage'],
      selection: [cleanCurrentFile],
    }),
  ).toEqual([]);
});
