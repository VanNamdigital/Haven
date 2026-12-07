import { describe, expect, it } from '@jest/globals';
import { doesUploadedChecksumMatch } from './jobs.service';

describe('uploaded checksum verification', () => {
  it('accepts a matching checksum regardless of hex casing', () => {
    expect(doesUploadedChecksumMatch('ABCDEF', 'abcdef')).toBe(true);
  });

  it('rejects a checksum mismatch', () => {
    expect(doesUploadedChecksumMatch('expected', 'actual')).toBe(false);
  });

  it('allows legacy versions with no stored checksum', () => {
    expect(doesUploadedChecksumMatch(null, 'actual')).toBe(true);
  });
});
