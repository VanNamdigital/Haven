import { describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';
import { FileEditLocksService } from '@common/file-edit-locks.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { FileWopiService } from './file-wopi.service';

function context() {
  const state = { view: true, edit: true, protectedPdf: false, exists: true, reads: 0, uploads: 0, saves: 0, bytes: Buffer.alloc(0) };
  const file = { id: 'file-1', workspaceId: 'workspace', folderId: 'folder', name: 'document.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', isDeleted: false, purgeRequestedAt: null as Date | null, lockedBy: null as string | null, createdBy: 'owner' };
  const version = { id: 'version-1', fileId: file.id, sizeBytes: '8', storageKey: 'files/document.docx', mimeType: file.mimeType };
  const locks = new FileEditLocksService(new ConfigService({ app: { nodeEnv: 'test' } }));
  const source = {
    verifyWopiAccessToken(_id: string, token: string) { return { fileId: file.id, workspaceId: file.workspaceId, versionId: version.id, userId: token === 'other' ? 'editor-2' : 'editor-1', mode: token === 'view' ? 'view' : 'edit' }; },
    async resolveFileWithVersion() { return file; },
    async assertFileCleanForAction() {},
    async findVersion() { return state.exists ? version : null; },
    assertVersionPromoted() {},
    async createUploadUrl() { state.uploads++; return { objectKey: 'staging/save' }; },
    async completeUpload() { await locks.assertWritable(file.id); state.saves++; return { fileId: file.id, versionId: 'version-2', createdVersion: true }; },
  };
  const access = { async hasEffectivePermissions(_user: string, _workspace: string, permissions: Permission[]) { return permissions.includes(Permission.EDIT) ? state.edit : state.view; } };
  const storage = {
    async readObject() { state.reads++; return Buffer.from('document'); },
    async putTempObjectStream(_key: string, stream: Readable) { const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); state.bytes = Buffer.concat(chunks); },
  };
  const delivery = {
    async resolve() { state.reads++; return { storageKey: version.storageKey, sizeBytes: version.sizeBytes, processed: false }; },
    async isRequired() { return state.protectedPdf; },
  };
  const service = new FileWopiService(new ConfigService(), source as never, access as never, storage as never, delivery as never, locks);
  return { state, file, version, locks, service };
}

describe('Office access and save', () => {
  it('stops both metadata and content reads after view permission is revoked', async () => {
    const { service, state } = context(); state.view = false;
    await expect(service.getWopiFileInfo('file-1', 'view')).rejects.toMatchObject({ status: 403 });
    await expect(service.getWopiFileContents('file-1', 'view')).rejects.toMatchObject({ status: 403 });
    expect(state.reads).toBe(0);
  });
  it.each(['trash', 'purge'])('rejects reads from files awaiting %s', async reason => {
    const { service, state, file } = context();
    if (reason === 'trash') file.isDeleted = true; else file.purgeRequestedAt = new Date();
    await expect(service.getWopiFileContents(file.id, 'view')).rejects.toMatchObject({ status: 404 });
    expect(state.reads).toBe(0);
  });
  it('returns 404 for a removed pinned version', async () => {
    const { service, state } = context(); state.exists = false;
    await expect(service.getWopiFileContents('file-1', 'view')).rejects.toMatchObject({ status: 404 });
    expect(state.reads).toBe(0);
  });
  it.each(['read-only', 'watermark', 'permission', 'manual-lock'])('advertises read-only when constrained by %s', async constraint => {
    const { service, state, file } = context();
    if (constraint === 'watermark') state.protectedPdf = true;
    if (constraint === 'permission') state.edit = false;
    if (constraint === 'manual-lock') file.lockedBy = 'another-user';
    const info = await service.getWopiFileInfo(file.id, constraint === 'read-only' ? 'view' : 'edit');
    expect(info.UserCanWrite).toBe(false); expect(info.ReadOnly).toBe(true); expect(info.SupportsLocks).toBe(false);
  });
  it('allows two authorized editors to share the same opaque lock', async () => {
    const { service } = context();
    expect((await service.processWopiLock('file-1', 'edit', 'LOCK', 'shared')).status).toBe(200);
    expect((await service.processWopiLock('file-1', 'other', 'REFRESH_LOCK', 'shared')).status).toBe(200);
    expect((await service.processWopiLock('file-1', 'other', 'LOCK', 'competing')).status).toBe(409);
    expect((await service.processWopiLock('file-1', 'other', 'UNLOCK', 'shared')).status).toBe(200);
  });
  it('does not mutate locks or saves using read-only tokens', async () => {
    const { service, state, locks } = context();
    await expect(service.processWopiLock('file-1', 'view', 'LOCK', 'session')).rejects.toMatchObject({ status: 403 });
    await expect(service.putWopiFileContents('file-1', 'view', Readable.from('document'), 8, 'session')).rejects.toMatchObject({ status: 403 });
    expect((await locks.operate('file-1', 'GET_LOCK')).lock).toBe(''); expect(state.uploads).toBe(0);
  });
  it('refuses a save after edit permission has been revoked', async () => {
    const { service, state } = context(); state.edit = false;
    await expect(service.putWopiFileContents('file-1', 'edit', Readable.from('document'), 8, 'session')).rejects.toMatchObject({ status: 403 });
    expect(state.uploads).toBe(0);
  });
  it.each([undefined, 'incorrect'])('refuses an unlocked or conflicting save (%#)', async lock => {
    const { service, state } = context();
    await service.processWopiLock('file-1', 'edit', 'LOCK', 'session');
    await expect(service.putWopiFileContents('file-1', 'edit', Readable.from('document'), 8, lock)).rejects.toMatchObject({ status: 409 });
    expect(state.uploads).toBe(0); expect(state.saves).toBe(0);
  });
  it('streams an authorized save through the version/antivirus pipeline', async () => {
    const { service, state, locks } = context();
    await service.processWopiLock('file-1', 'edit', 'LOCK', 'session');
    const result = await service.putWopiFileContents('file-1', 'edit', Readable.from('document'), 8, 'session');
    expect(result).toMatchObject({ versionId: 'version-2', wopiSave: 'accepted_pending_antivirus_scan' });
    expect(state.bytes.toString()).toBe('document'); expect(state.saves).toBe(1);
    await expect(locks.assertWritable('file-1')).rejects.toMatchObject({ status: 409 });
  });
});
