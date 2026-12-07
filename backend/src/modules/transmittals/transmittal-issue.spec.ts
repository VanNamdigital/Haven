import { describe, expect, it } from '@jest/globals';
import { resolvePinnedFileVersionId } from './transmittal-document-version';

/**
 * Transmittal FileVersion pinning contract (Phase 3).
 * Once issued, the item keeps pointing at the pinned version regardless of
 * later uploads — supersede creates a NEW item, never rewrites history.
 */
describe('transmittal issue pinning', () => {
  it('prefers explicitly requested version over current', () => {
    expect(resolvePinnedFileVersionId('v-explicit', 'v-current')).toBe('v-explicit');
  });

  it('falls back to current version in draft', () => {
    expect(resolvePinnedFileVersionId(null, 'v-current')).toBe('v-current');
    expect(resolvePinnedFileVersionId(undefined, 'v-current')).toBe('v-current');
  });

  it('returns null when no version exists (issue must fail)', () => {
    expect(resolvePinnedFileVersionId(null, null)).toBeNull();
  });

  it('pin immutability: frozen pointer never follows later current version', () => {
    let pinned = resolvePinnedFileVersionId(null, 'v1');
    // Later upload creates v2 as current — pinned value stays v1.
    const laterCurrent = 'v2';
    expect(pinned).toBe('v1');
    expect(pinned).not.toBe(laterCurrent);
    // Supersede records a new pointer; old pin is untouched.
    const supersededPin = resolvePinnedFileVersionId(null, laterCurrent);
    expect(supersededPin).toBe('v2');
    expect(pinned).toBe('v1');
  });
});
