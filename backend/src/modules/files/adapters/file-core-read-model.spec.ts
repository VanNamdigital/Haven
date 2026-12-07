import { describe, expect, it } from '@jest/globals';
import { toFileReadModel, toFileVersionReadModel } from './file-core-read-model';

describe('Drive Core file read-model mapping', () => {
  it('exposes only the stable file fields promised by FileReadPort', () => {
    const model = toFileReadModel({
      id: 'file-1',
      workspaceId: 'workspace-1',
      currentVersionId: 'version-2',
      isDeleted: false,
    });

    expect(model).toEqual({
      id: 'file-1',
      workspaceId: 'workspace-1',
      currentVersionId: 'version-2',
      isDeleted: false,
    });
  });

  it('derives a version workspace from its owning file', () => {
    const model = toFileVersionReadModel({
      id: 'version-2',
      fileId: 'file-1',
      versionNumber: 2,
      isCurrent: true,
      file: { workspaceId: 'workspace-1' },
    });

    expect(model).toEqual({
      id: 'version-2',
      fileId: 'file-1',
      workspaceId: 'workspace-1',
      versionNumber: 2,
      isCurrent: true,
    });
  });
});
