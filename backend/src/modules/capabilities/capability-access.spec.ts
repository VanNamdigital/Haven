import { describe, expect, it } from '@jest/globals';
import {
  evaluateCapabilityAccess,
  requestCapabilityIntent,
} from './capability-access';
import type { CapabilityAccessIntent, CapabilityModeValue } from '@common/contracts/capability';

type CapabilityAccessCase = [
  mode: CapabilityModeValue,
  intent: CapabilityAccessIntent,
  allowed: boolean,
  reason: 'CAPABILITY_DISABLED' | 'CAPABILITY_READ_ONLY' | undefined,
];

const ACCESS_CASES: CapabilityAccessCase[] = [
  ['ACTIVE', 'READ', true, undefined],
  ['ACTIVE', 'WRITE', true, undefined],
  ['READ_ONLY', 'READ', true, undefined],
  ['READ_ONLY', 'WRITE', false, 'CAPABILITY_READ_ONLY'],
  ['DISABLED', 'READ', false, 'CAPABILITY_DISABLED'],
  ['DISABLED', 'WRITE', false, 'CAPABILITY_DISABLED'],
];

describe('capability access policy', () => {
  it.each(ACCESS_CASES)('enforces %s for %s intent', (mode, intent, allowed, reason) => {
    const decision = evaluateCapabilityAccess(mode, intent);

    expect(decision.allowed).toBe(allowed);
    expect(decision.allowed ? undefined : decision.reason).toBe(reason);
  });

  it('classifies safe HTTP methods as reads and every mutation as a write', () => {
    expect(requestCapabilityIntent('GET')).toBe('READ');
    expect(requestCapabilityIntent('head')).toBe('READ');
    expect(requestCapabilityIntent('OPTIONS')).toBe('READ');
    expect(requestCapabilityIntent('PATCH')).toBe('WRITE');
    expect(requestCapabilityIntent('POST')).toBe('WRITE');
    expect(requestCapabilityIntent('DELETE')).toBe('WRITE');
  });
});
