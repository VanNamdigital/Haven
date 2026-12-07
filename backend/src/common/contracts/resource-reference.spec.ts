import { describe, expect, it } from '@jest/globals';
import {
  RESOURCE_REFERENCE_TYPES,
  type ResourceReference,
} from './resource-reference';
import { FILE_READ_PORT } from '@modules/files/ports/file-read.port';
import { FILE_REFERENCE_PORT } from '@modules/files/ports/file-reference.port';

describe('ResourceReference contract', () => {
  it('uses the stable resource types agreed for the capability boundary', () => {
    const reference: ResourceReference = {
      workspaceId: 'workspace-1',
      resourceType: 'FILE_VERSION',
      resourceId: 'file-version-1',
    };

    expect(RESOURCE_REFERENCE_TYPES).toEqual([
      'FILE',
      'FILE_VERSION',
      'FOLDER',
      'TRANSMITTAL',
      'PACKAGE',
      'ISSUE',
    ]);
    expect(reference).toEqual({
      workspaceId: 'workspace-1',
      resourceType: 'FILE_VERSION',
      resourceId: 'file-version-1',
    });
  });

  it('uses distinct Drive Core port tokens', () => {
    expect(typeof FILE_READ_PORT).toBe('symbol');
    expect(typeof FILE_REFERENCE_PORT).toBe('symbol');
    expect(FILE_READ_PORT).not.toBe(FILE_REFERENCE_PORT);
  });
});
