import { describe, expect, it } from '@jest/globals';
import { getVerifiedUploadObjectKey } from './verified-upload-object';

describe('verified upload snapshots', () => {
  it('uses a server-owned namespace and ignores staging path segments', () => {
    expect(getVerifiedUploadObjectKey('workspace-1', 'staging/workspace-1/upload-1.pdf'))
      .toBe('verified/workspace-1/upload-1.pdf');
  });
});
