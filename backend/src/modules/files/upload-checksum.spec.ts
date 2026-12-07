import { describe, expect, it } from '@jest/globals';
import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { createUploadChecksum, doesChecksumMatch, isValidSha256 } from './upload-checksum';

describe('upload checksum integrity', () => {
  it('hashes multiple streamed chunks as the complete object', () => {
    const chunks = [Buffer.from('Haven '), Buffer.from('Workspace')];
    const checksum = createUploadChecksum();
    chunks.forEach((chunk) => checksum.update(chunk));
    expect(checksum.finish(15)).toBe(createHash('sha256').update(Buffer.concat(chunks)).digest('hex'));
  });

  it('rejects a streamed object whose size changed', () => {
    const checksum = createUploadChecksum();
    checksum.update(Buffer.from('short'));
    expect(() => checksum.finish(6)).toThrow(BadRequestException);
  });

  it('validates the optional client SHA-256 assertion and compares case-insensitively', () => {
    const digest = 'a'.repeat(64);
    expect(isValidSha256(digest)).toBe(true);
    expect(isValidSha256('z'.repeat(64))).toBe(false);
    expect(doesChecksumMatch(undefined, digest)).toBe(true);
    expect(doesChecksumMatch(digest.toUpperCase(), digest)).toBe(true);
    expect(doesChecksumMatch('b'.repeat(64), digest)).toBe(false);
  });
});
