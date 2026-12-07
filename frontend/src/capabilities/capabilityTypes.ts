/**
 * Capability keys are deliberately shared as stable strings.  New UI code must
 * not treat an unknown key as enabled: the backend is still the authority, but
 * this keeps a new capability opt-in on the client as well.
 */
export const CAPABILITY_KEYS = [
  'files',
  'sharing',
  'search',
  'metadata',
  'workflow',
  'approval',
  'review',
  'transmittal',
  'tasks',
  'issues',
  'handover',
] as const;

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];

export const CAPABILITY_MODES = ['ACTIVE', 'READ_ONLY', 'DISABLED'] as const;

export type CapabilityMode = (typeof CAPABILITY_MODES)[number];

export type CapabilitySource = 'PROFILE' | 'OVERRIDE';

export type CapabilityConfiguration = Record<string, unknown>;

export type EffectiveCapability = {
  key: CapabilityKey;
  mode: CapabilityMode;
  configuration: CapabilityConfiguration;
  enabled?: boolean;
  source?: CapabilitySource;
  id?: string;
  name?: string;
  category?: string;
  description?: string;
  version?: string;
};

export type CapabilityMap = Readonly<Record<CapabilityKey, EffectiveCapability>>;

export type CapabilityCollection = Readonly<
  Partial<Record<CapabilityKey, EffectiveCapability | CapabilityMode>>
>;

export type CapabilityRolloutScope = 'disabled' | 'global' | 'workspace_allowlist';

export type CapabilityRollout = Readonly<{
  enabled: boolean;
  scope: CapabilityRolloutScope;
}>;

export type CapabilityDataSource = 'api' | 'fallback' | 'legacy';

export type CapabilityLoadState = 'idle' | 'loading' | 'ready' | 'fallback' | 'legacy';

export type WorkspaceCapabilitySnapshot = {
  workspaceId: string | null;
  capabilities: CapabilityMap;
  source: CapabilityDataSource;
  rollout?: CapabilityRollout | null;
  fetchedAt?: string;
};

const CAPABILITY_KEY_SET = new Set<string>(CAPABILITY_KEYS);
const CAPABILITY_MODE_SET = new Set<string>(CAPABILITY_MODES);

export function isCapabilityKey(value: unknown): value is CapabilityKey {
  return typeof value === 'string' && CAPABILITY_KEY_SET.has(value);
}

export function isCapabilityMode(value: unknown): value is CapabilityMode {
  return typeof value === 'string' && CAPABILITY_MODE_SET.has(value);
}

/**
 * Produces a complete map so consumers can safely resolve a key without
 * assuming the API returned every catalog item.
 */
export function createCapabilityMap(
  defaultMode: CapabilityMode = 'DISABLED',
  modeOverrides: Partial<Record<CapabilityKey, CapabilityMode>> = {},
): CapabilityMap {
  return CAPABILITY_KEYS.reduce<Record<CapabilityKey, EffectiveCapability>>(
    (result, key) => {
      result[key] = {
        key,
        mode: modeOverrides[key] ?? defaultMode,
        configuration: {},
      };
      return result;
    },
    {} as Record<CapabilityKey, EffectiveCapability>,
  );
}

export function createCapabilityMapFromEntries(
  entries: readonly EffectiveCapability[],
  defaultMode: CapabilityMode = 'DISABLED',
): CapabilityMap {
  const result = { ...createCapabilityMap(defaultMode) } as Record<
    CapabilityKey,
    EffectiveCapability
  >;

  for (const entry of entries) {
    result[entry.key] = {
      ...entry,
      configuration: entry.configuration ?? {},
    };
  }

  return result;
}

/**
 * If the capability endpoint is unavailable, keep the Drive shell usable but
 * fail closed for optional business capabilities. This avoids presenting a
 * workflow/transmittal action whose effective mode is unknown; backend guards
 * remain the final authorization check in every case.
 */
export function createLegacyCapabilityFallback(
  workspaceId: string | null,
): WorkspaceCapabilitySnapshot {
  return {
    workspaceId,
    capabilities: createCapabilityMap('DISABLED', {
      files: 'ACTIVE',
      sharing: 'ACTIVE',
      search: 'ACTIVE',
    }),
    source: 'fallback',
  };
}

/**
 * Keeps existing workspaces on their pre-capability navigation and action
 * policy until M7 explicitly enables enforcement for that workspace. This is
 * distinct from a failed API request, which must fail closed for business UI.
 */
export function createRolloutDisabledLegacyCapabilities(
  workspaceId: string | null,
): WorkspaceCapabilitySnapshot {
  return {
    workspaceId,
    capabilities: createCapabilityMap('ACTIVE', { handover: 'DISABLED' }),
    source: 'legacy',
    rollout: { enabled: false, scope: 'disabled' },
  };
}

/** Capability-management mutations stay hidden until backend rollout says yes. */
export function isCapabilityRolloutEnabled(
  snapshot: Pick<WorkspaceCapabilitySnapshot, 'rollout'>,
): boolean {
  return snapshot.rollout?.enabled === true;
}

export function getCapabilityMode(
  capabilities: CapabilityCollection | null | undefined,
  key: CapabilityKey,
): CapabilityMode {
  const capability = capabilities?.[key];
  if (!capability) {
    return 'DISABLED';
  }

  if (typeof capability === 'string') {
    return capability;
  }

  return capability.enabled === false ? 'DISABLED' : capability.mode;
}

export function isCapabilityReadable(
  capabilities: CapabilityCollection | null | undefined,
  key: CapabilityKey,
): boolean {
  return getCapabilityMode(capabilities, key) !== 'DISABLED';
}

export function isCapabilityWritable(
  capabilities: CapabilityCollection | null | undefined,
  key: CapabilityKey,
): boolean {
  return getCapabilityMode(capabilities, key) === 'ACTIVE';
}
