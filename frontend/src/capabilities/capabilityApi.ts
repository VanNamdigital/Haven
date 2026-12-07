import { api } from '../lib/api';
import {
  createCapabilityMapFromEntries,
  isCapabilityKey,
  isCapabilityMode,
  type CapabilityConfiguration,
  type CapabilityRollout,
  type CapabilitySource,
  type EffectiveCapability,
  type WorkspaceCapabilitySnapshot,
} from './capabilityTypes';

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unwrapEnvelope(payload: unknown): unknown {
  if (isRecord(payload) && 'data' in payload) {
    return payload.data;
  }

  return payload;
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readConfiguration(value: unknown): CapabilityConfiguration {
  return isRecord(value) ? value : {};
}

function readSource(value: unknown): CapabilitySource | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const source = value.toUpperCase();
  return source === 'PROFILE' || source === 'OVERRIDE' ? source : undefined;
}

function readRollout(value: unknown): CapabilityRollout | null {
  if (!isRecord(value) || typeof value.enabled !== 'boolean') {
    return null;
  }
  const scope = value.scope;
  if (scope !== 'disabled' && scope !== 'global' && scope !== 'workspace_allowlist') {
    return null;
  }
  return { enabled: value.enabled, scope };
}

function readMode(value: unknown, enabled: unknown): 'ACTIVE' | 'READ_ONLY' | 'DISABLED' {
  const normalized = typeof value === 'string' ? value.toUpperCase() : value;
  if (enabled === false) {
    return 'DISABLED';
  }

  return isCapabilityMode(normalized) ? normalized : 'DISABLED';
}

function normalizeCapabilityEntry(value: unknown): EffectiveCapability | null {
  if (!isRecord(value)) {
    return null;
  }

  const key = value.key ?? value.capabilityKey ?? value.capability_key;
  if (!isCapabilityKey(key)) {
    return null;
  }

  const enabled = typeof value.enabled === 'boolean' ? value.enabled : undefined;

  return {
    key,
    mode: readMode(value.mode, enabled),
    configuration: readConfiguration(value.configuration ?? value.config),
    ...(enabled === undefined ? {} : { enabled }),
    ...(readSource(value.source) === undefined ? {} : { source: readSource(value.source) }),
    ...(readString(value.id) === undefined ? {} : { id: readString(value.id) }),
    ...(readString(value.name) === undefined ? {} : { name: readString(value.name) }),
    ...(readString(value.category) === undefined ? {} : { category: readString(value.category) }),
    ...(readString(value.description) === undefined
      ? {}
      : { description: readString(value.description) }),
    ...(readString(value.version) === undefined ? {} : { version: readString(value.version) }),
  };
}

function entriesFromMap(value: UnknownRecord): unknown[] {
  return Object.entries(value).map(([key, entry]) => {
    if (isRecord(entry)) {
      return { key, ...entry };
    }

    return { key, mode: entry };
  });
}

function extractCapabilityEntries(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (!isRecord(payload)) {
    return null;
  }

  const candidates = [payload.capabilities, payload.effectiveCapabilities, payload.items];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate;
    }
    if (isRecord(candidate)) {
      return entriesFromMap(candidate);
    }
  }

  // Accept a keyed map as a compatibility shape, but only when it contains a
  // known capability key.  This prevents arbitrary API responses becoming an
  // accidental all-disabled success.
  if (Object.keys(payload).some(isCapabilityKey)) {
    return entriesFromMap(payload);
  }

  return null;
}

/**
 * Fetches effective capability assignments.  It accepts both the planned
 * `{ capabilities: [...] }` response and common legacy envelope/map shapes.
 */
export async function fetchWorkspaceCapabilities(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<WorkspaceCapabilitySnapshot> {
  const response = await api.get(`/workspaces/${encodeURIComponent(workspaceId)}/capabilities`, {
    signal,
  });
  const payload = unwrapEnvelope(response.data);
  const entries = extractCapabilityEntries(payload);

  if (!entries) {
    throw new Error('Capability API returned an unsupported response.');
  }

  const normalizedEntries = entries
    .map(normalizeCapabilityEntry)
    .filter((entry): entry is EffectiveCapability => entry !== null);
  const responseWorkspaceId = isRecord(payload)
    ? readString(payload.workspaceId ?? payload.workspace_id)
    : undefined;
  const rollout = isRecord(payload) ? readRollout(payload.rollout) : null;

  return {
    workspaceId: responseWorkspaceId ?? workspaceId,
    capabilities: createCapabilityMapFromEntries(normalizedEntries),
    source: 'api',
    rollout,
    fetchedAt: new Date().toISOString(),
  };
}
