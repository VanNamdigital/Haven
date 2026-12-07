import { describe, expect, it } from '@jest/globals';
import { isPlatformEventId } from './domain-event';
import { createFileAvailabilityEvents } from './file-availability-events';

const input = {
  workspaceId: '9d19cc3c-7815-4b6e-9171-39911372f172',
  actorId: 'f5635b90-822c-4305-a571-1b153dc6e81a',
  fileId: 'c50f3329-2fd2-4f65-8ee9-7e7ae8dbeec9',
  fileVersionId: '907f5536-aa13-4a71-a15f-5f916529e1fd',
  folderId: '322317ea-fd3c-4dd7-b9bc-5df1f0d1eb34',
  fileName: 'drawing.pdf',
  versionNumber: 2,
  mimeType: 'application/pdf',
  sizeBytes: '1024',
  isNewFile: true,
} as const;

describe('createFileAvailabilityEvents', () => {
  it('emits file and version events only for a newly available file', () => {
    const events = createFileAvailabilityEvents(input);

    expect(events.map((event) => event.key)).toEqual(['file.created', 'file.version.created']);
    expect(events[0]).toMatchObject({
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      resource: {
        workspaceId: input.workspaceId,
        resourceType: 'FILE',
        resourceId: input.fileId,
      },
      payload: expect.objectContaining({
        fileVersionId: input.fileVersionId,
        antivirusScanStatus: 'CLEAN',
      }),
    });
    expect(events.every((event) => isPlatformEventId(event.id))).toBe(true);
  });

  it('emits only the new version when a clean file already exists', () => {
    const events = createFileAvailabilityEvents({ ...input, isNewFile: false });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      key: 'file.version.created',
      resource: {
        resourceType: 'FILE_VERSION',
        resourceId: input.fileVersionId,
      },
      payload: expect.objectContaining({
        fileId: input.fileId,
        versionNumber: input.versionNumber,
        audit: expect.objectContaining({ action: 'file.version.available' }),
      }),
    });
  });
});
