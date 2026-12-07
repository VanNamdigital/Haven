import { describe, expect, it } from '@jest/globals';
import type { FileReadPort } from '../ports';
import { FileReferenceAdapter } from './file-reference.adapter';

describe('FileReferenceAdapter', () => {
  it('turns a canonical file read model into a binary-free resource reference', async () => {
    const fileReadPort: FileReadPort = {
      async findFile(fileId) {
        return {
          id: fileId,
          workspaceId: 'workspace-1',
          currentVersionId: 'version-1',
          isDeleted: false,
        };
      },
      async findFileVersion() {
        return null;
      },
    };

    const reference = await new FileReferenceAdapter(fileReadPort).getFileReference('file-1');

    expect(reference).toEqual({
      workspaceId: 'workspace-1',
      resourceType: 'FILE',
      resourceId: 'file-1',
    });
  });

  it('uses the version owner workspace and preserves missing references as null', async () => {
    const fileReadPort: FileReadPort = {
      async findFile() {
        return null;
      },
      async findFileVersion(fileVersionId) {
        return fileVersionId === 'version-1'
          ? {
              id: fileVersionId,
              fileId: 'file-1',
              workspaceId: 'workspace-1',
              versionNumber: 1,
              isCurrent: true,
            }
          : null;
      },
    };
    const adapter = new FileReferenceAdapter(fileReadPort);

    await expect(adapter.getFileReference('missing-file')).resolves.toBeNull();
    await expect(adapter.getFileVersionReference('version-1')).resolves.toEqual({
      workspaceId: 'workspace-1',
      resourceType: 'FILE_VERSION',
      resourceId: 'version-1',
    });
    await expect(adapter.getFileVersionReference('missing-version')).resolves.toBeNull();
  });
});
