import type { FileReadModel, FileVersionReadModel } from '../ports';

type FileReadRecord = Readonly<{
  id: string;
  workspaceId: string;
  currentVersionId: string | null;
  isDeleted: boolean;
}>;

type FileVersionReadRecord = Readonly<{
  id: string;
  fileId: string;
  versionNumber: number;
  isCurrent: boolean;
  file: Readonly<{
    workspaceId: string;
  }>;
}>;

/**
 * Maps the minimum Drive Core read model exposed through the port. Keeping
 * this mapping here prevents ORM entities from leaking to callers.
 */
export function toFileReadModel(file: FileReadRecord): FileReadModel {
  return {
    id: file.id,
    workspaceId: file.workspaceId,
    currentVersionId: file.currentVersionId,
    isDeleted: file.isDeleted,
  };
}

/**
 * A FileVersion belongs to a File, so its workspace identity is always read
 * from that canonical owner rather than accepted from a request payload.
 */
export function toFileVersionReadModel(version: FileVersionReadRecord): FileVersionReadModel {
  return {
    id: version.id,
    fileId: version.fileId,
    workspaceId: version.file.workspaceId,
    versionNumber: version.versionNumber,
    isCurrent: version.isCurrent,
  };
}
