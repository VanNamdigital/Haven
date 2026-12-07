/**
 * Injection token and read model for consumers that need Drive Core file
 * metadata without depending on FilesService's compatibility facade.
 *
 * M0 deliberately declares the port only. Its adapter and DI wiring belong to
 * the Drive Core extraction work in M1/M2.
 */
export const FILE_READ_PORT = Symbol('drive-core.file-read-port');

export type FileReadModel = {
  id: string;
  workspaceId: string;
  currentVersionId: string | null;
  isDeleted: boolean;
};

export type FileVersionReadModel = {
  id: string;
  fileId: string;
  workspaceId: string;
  versionNumber: number;
  isCurrent: boolean;
};

export interface FileReadPort {
  findFile(fileId: string): Promise<FileReadModel | null>;
  findFileVersion(fileVersionId: string): Promise<FileVersionReadModel | null>;
}
