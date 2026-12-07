import { auditHash, canonicalJson } from './audit-hash';
import { describe, expect, it } from '@jest/globals';

const payload = {
  prevHash: null, workspaceId: null, userId: null,
  action: 'test', resourceType: 'system', resourceId: 'test',
  timestamp: '2026-10-03T00:00:00.000Z',
  details: { z: { longKey: 2, a: 1 }, a: [{ z: true, a: null }] },
};

describe('audit hashing across JSONB round trips', () => {
  it('ignores object-key ordering recursively but preserves array ordering', () => {
    const reordered = { ...payload, details: { a: [{ a: null, z: true }], z: { a: 1, longKey: 2 } } };
    expect(auditHash(payload, 2)).toBe(auditHash(reordered, 2));
    expect(auditHash({ ...payload, details: { values: [1, 2] } }, 2))
      .not.toBe(auditHash({ ...payload, details: { values: [2, 1] } }, 2));
  });

  it('normalizes values according to JSON serialization before hashing', () => {
    expect(canonicalJson({ z: undefined, a: new Date(payload.timestamp), b: NaN }))
      .toBe('{"a":"2026-10-03T00:00:00.000Z","b":null}');
  });

  it('keeps legacy hashing intact and refuses unknown versions', () => {
    expect(auditHash(payload, 1)).not.toBe(auditHash(payload, 2));
    expect(() => auditHash(payload, 3)).toThrow('Unsupported audit hash version');
  });

  it('authenticates IP and user-agent in v2 without changing legacy hashes', () => {
    expect(auditHash({ ...payload, ipAddress: '127.0.0.1' }, 2)).not.toBe(auditHash(payload, 2));
    expect(auditHash({ ...payload, userAgent: 'changed' }, 2)).not.toBe(auditHash(payload, 2));
    expect(auditHash({ ...payload, ipAddress: '127.0.0.1', userAgent: 'changed' }, 1)).toBe(auditHash(payload, 1));
  });
});
