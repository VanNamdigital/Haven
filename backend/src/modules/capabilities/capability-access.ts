import type { CapabilityAccessIntent, CapabilityModeValue } from '@common/contracts/capability';

export type CapabilityAccessDecision =
  | { allowed: true }
  | { allowed: false; reason: 'CAPABILITY_DISABLED' | 'CAPABILITY_READ_ONLY' };

/**
 * Pure policy seam shared by the HTTP guard and focused tests. Capability is
 * only one half of authorization: callers must still run the permission
 * guard before treating an allowed result as an authorized action.
 */
export function evaluateCapabilityAccess(
  mode: CapabilityModeValue,
  intent: CapabilityAccessIntent,
): CapabilityAccessDecision {
  if (mode === 'DISABLED') {
    return { allowed: false, reason: 'CAPABILITY_DISABLED' };
  }

  if (mode === 'READ_ONLY' && intent === 'WRITE') {
    return { allowed: false, reason: 'CAPABILITY_READ_ONLY' };
  }

  return { allowed: true };
}

export function requestCapabilityIntent(method: string): CapabilityAccessIntent {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) ? 'READ' : 'WRITE';
}
