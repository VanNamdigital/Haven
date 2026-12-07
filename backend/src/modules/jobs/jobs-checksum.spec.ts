import { describe, expect, it } from '@jest/globals';
import { doesUploadedChecksumMatch } from './jobs.service';

describe('antivirus streamed checksum comparison', () => {
  it('accepts the server-verified snapshot digest', () => {
    expect(doesUploadedChecksumMatch('a'.repeat(64), 'a'.repeat(64))).toBe(true);
  });

  it('rejects content changed after completion checksum verification', () => {
    expect(doesUploadedChecksumMatch('a'.repeat(64), 'b'.repeat(64))).toBe(false);
  });

  it('retains compatibility for historical versions without a checksum', () => {
    expect(doesUploadedChecksumMatch(null, 'b'.repeat(64))).toBe(true);
  });
});
