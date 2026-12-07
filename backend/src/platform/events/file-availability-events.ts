import { createDomainEvent, type DomainEvent } from './domain-event';

export type FileAvailabilityEventInput = Readonly<{
  workspaceId: string;
  actorId: string | null;
  fileId: string;
  fileVersionId: string;
  folderId: string;
  fileName: string;
  versionNumber: number;
  mimeType: string;
  sizeBytes: string;
  isNewFile: boolean;
}>;

/** Emits availability only after a version has passed antivirus promotion. */
export function createFileAvailabilityEvents(
  input: FileAvailabilityEventInput,
): readonly DomainEvent[] {
  const details = {
    fileVersionId: input.fileVersionId,
    folderId: input.folderId,
    versionNumber: input.versionNumber,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    antivirusScanStatus: 'CLEAN',
  };
  const versionEvent = createDomainEvent({
    key: 'file.version.created',
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    resource: {
      workspaceId: input.workspaceId,
      resourceType: 'FILE_VERSION',
      resourceId: input.fileVersionId,
    },
    payload: {
      fileId: input.fileId,
      fileVersionId: input.fileVersionId,
      folderId: input.folderId,
      fileName: input.fileName,
      versionNumber: input.versionNumber,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      antivirusScanStatus: 'CLEAN',
      audit: {
        action: 'file.version.available',
        resourceType: 'file_version',
        resourceId: input.fileVersionId,
        details,
      },
    },
  });

  if (!input.isNewFile) {
    return [versionEvent];
  }

  return [
    createDomainEvent({
      key: 'file.created',
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      resource: {
        workspaceId: input.workspaceId,
        resourceType: 'FILE',
        resourceId: input.fileId,
      },
      payload: {
        fileId: input.fileId,
        fileVersionId: input.fileVersionId,
        folderId: input.folderId,
        fileName: input.fileName,
        versionNumber: input.versionNumber,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        antivirusScanStatus: 'CLEAN',
        audit: {
          action: 'file.available',
          resourceType: 'file',
          resourceId: input.fileId,
          details,
        },
      },
    }),
    versionEvent,
  ];
}
