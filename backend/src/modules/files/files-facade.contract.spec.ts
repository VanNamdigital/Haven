import { describe, expect, it } from '@jest/globals';
import { FilesService } from './files.service';
import { FileBulkService } from './services/file-bulk.service';
import { FileDownloadService } from './services/file-download.service';
import { FileLifecycleService } from './services/file-lifecycle.service';
import { FileQueryService } from './services/file-query.service';
import { FileReservationService } from './services/file-reservation.service';
import { FileRetentionService } from './services/file-retention.service';
import { FileUploadService } from './services/file-upload.service';
import { FileChunkUploadService } from './services/file-chunk-upload.service';
import { FileVersionService } from './services/file-version.service';
import type { FilePreviewPort } from './ports/file-preview.port';

/**
 * Contract: FilesService is a thin facade. Every public controller-facing
 * method must exist and delegate without owning business logic.
 */
describe('FilesService facade contract', () => {
  function createFacade(calls: Array<{ method: string; args: unknown[] }>): FilesService {
    const record = (method: string) =>
      function (this: unknown, ...args: unknown[]) {
        calls.push({ method, args });
        return Promise.resolve({ delegated: method });
      };

    const download = {
      getInlineContentDisposition: record('getInlineContentDisposition'),
      getAttachmentContentDisposition: record('getAttachmentContentDisposition'),
      getDownloadUrl: record('getDownloadUrl'),
    } as unknown as FileDownloadService;

    const upload = {
      createUploadUrl: record('createUploadUrl'),
      putProtectedUpload: record('putProtectedUpload'),
      putProtectedUploadStream: record('putProtectedUploadStream'),
      completeUpload: record('completeUpload'),
    } as unknown as FileUploadService;

    const chunkUpload = {
      initChunkUpload: record('initChunkUpload'),
      putChunkPart: record('putChunkPart'),
      completeChunkUpload: record('completeChunkUpload'),
    } as unknown as FileChunkUploadService;

    const query = {
      listByFolder: record('listByFolder'),
      getFile: record('getFile'),
      listVersions: record('listVersions'),
    } as unknown as FileQueryService;

    const preview = {
      getPreviewStatus: record('getPreviewStatus'),
      retryPreview: record('retryPreview'),
      getPreviewOpenTabUrl: record('getPreviewOpenTabUrl'),
      getPreviewInfo: record('getPreviewInfo'),
    } as unknown as FilePreviewPort;

    const version = {
      compareVersions: record('compareVersions'),
      compareFiles: record('compareFiles'),
      rollbackVersion: record('rollbackVersion'),
    } as unknown as FileVersionService;

    const lifecycle = {
      rename: record('rename'),
      move: record('move'),
      copy: record('copy'),
      softDelete: record('softDelete'),
      restore: record('restore'),
      updateMetadata: record('updateMetadata'),
      lock: record('lock'),
    } as unknown as FileLifecycleService;

    const bulkService = { bulk: record('bulk') } as unknown as FileBulkService;
    const retention = {
      updateLegalHold: record('updateLegalHold'),
      emptyTrash: record('emptyTrash'),
    } as unknown as FileRetentionService;
    const reservation = {} as FileReservationService;

    return new FilesService(
      download,
      upload,
      chunkUpload,
      query,
      preview,
      version,
      lifecycle,
      bulkService,
      retention,
      reservation,
    );
  }

  it('delegates createUploadUrl and completeUpload to FileUploadService', async () => {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    const facade = createFacade(calls);
    const actor = { id: 'u1' };

    await facade.createUploadUrl(actor, { workspaceId: 'w' } as never);
    await facade.completeUpload(actor, { workspaceId: 'w' } as never);

    expect(calls.map((c) => c.method)).toEqual(['createUploadUrl', 'completeUpload']);
  });

  it('delegates lifecycle operations', async () => {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    const facade = createFacade(calls);
    const actor = { id: 'u1' };

    await facade.rename(actor, 'w', 'f', { name: 'x' } as never);
    await facade.move(actor, 'w', 'f', { folderId: 'folder' } as never);
    await facade.softDelete(actor, 'w', 'f');
    await facade.restore(actor, 'w', 'f');

    expect(calls.map((c) => c.method)).toEqual(['rename', 'move', 'softDelete', 'restore']);
  });

  it('delegates version rollback and download', async () => {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    const facade = createFacade(calls);
    const actor = { id: 'u1' };

    await facade.rollbackVersion(actor, 'w', 'f', 'v');
    await facade.getDownloadUrl(actor, 'f', { workspaceId: 'w' } as never);

    expect(calls.map((c) => c.method)).toEqual(['rollbackVersion', 'getDownloadUrl']);
  });

  it('delegates chunked upload init/part/complete to FileChunkUploadService', async () => {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    const facade = createFacade(calls);
    const actor = { id: 'u1' };

    await facade.initChunkUpload(actor, { workspaceId: 'w' } as never);
    await facade.putChunkPart('token', 0, 2, Buffer.from('x'));
    await facade.completeChunkUpload(actor, { workspaceId: 'w' } as never);

    expect(calls.map((c) => c.method)).toEqual([
      'initChunkUpload',
      'putChunkPart',
      'completeChunkUpload',
    ]);
  });
});
