import { describe, expect, test } from '@jest/globals';
import { resolvePinnedFileVersionId } from './transmittal-document-version';

describe('transmittal document version pinning', () => {
  test('preserves an explicitly selected file version', () => {
    expect(resolvePinnedFileVersionId('version-2', 'version-3')).toBe('version-2');
  });

  test('pins the current file version when a draft omits one', () => {
    expect(resolvePinnedFileVersionId(null, 'version-3')).toBe('version-3');
  });

  test('requires a file version when a file has no current version', () => {
    expect(resolvePinnedFileVersionId(undefined, null)).toBeNull();
  });
});
