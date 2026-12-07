import { describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { FileEditLocksService } from './file-edit-locks.service';

class ClockedLocks extends FileEditLocksService {
  time = 1000;
  constructor() { super(new ConfigService({ app: { nodeEnv: 'test' } })); }
  protected now(): number { return this.time; }
}

describe('Office file locks', () => {
  it('allows a shared editor lock and rejects competing writers', async () => {
    const locks = new ClockedLocks();
    expect(await locks.operate('file', 'LOCK', 'editor-session')).toEqual({ status: 200, lock: 'editor-session' });
    expect(await locks.operate('file', 'LOCK', 'other-session')).toEqual({ status: 409, lock: 'editor-session' });
    await expect(locks.assertWritable('file')).rejects.toMatchObject({ status: 409 });
    await locks.withLock('file', 'editor-session', async () => { await locks.assertWritable('file'); });
    await expect(locks.assertWritable('file')).rejects.toMatchObject({ status: 409 });
    expect(await locks.operate('file', 'UNLOCK', 'editor-session')).toEqual({ status: 200, lock: '' });
    await expect(locks.assertWritable('file')).resolves.toBeUndefined();
  });
  it('refreshes and automatically expires locks after 30 minutes', async () => {
    const locks = new ClockedLocks();
    await locks.operate('file', 'LOCK', 'session');
    locks.time += 29 * 60_000;
    expect((await locks.operate('file', 'REFRESH_LOCK', 'session')).status).toBe(200);
    locks.time += 29 * 60_000;
    expect((await locks.operate('file', 'GET_LOCK')).lock).toBe('session');
    locks.time += 60_000;
    expect(await locks.operate('file', 'REFRESH_LOCK', 'session')).toEqual({ status: 409, lock: '' });
  });
  it('only replaces an existing lock when the old opaque ID matches', async () => {
    const locks = new ClockedLocks();
    await locks.operate('file', 'LOCK', 'old');
    expect((await locks.operate('file', 'LOCK', 'new', 'wrong')).status).toBe(409);
    expect(await locks.operate('file', 'LOCK', 'new', 'old')).toEqual({ status: 200, lock: 'new' });
    expect(await locks.operate('file', 'UNLOCK', 'old')).toEqual({ status: 409, lock: 'new' });
  });
  it('keeps lock grants scoped to one file and one asynchronous save', async () => {
    const locks = new ClockedLocks();
    await locks.operate('a', 'LOCK', 'shared');
    await locks.operate('b', 'LOCK', 'shared');
    await locks.withLock('a', 'shared', async () => {
      await locks.assertWritable('a');
      await expect(locks.assertWritable('b')).rejects.toMatchObject({ status: 409 });
    });
    await expect(locks.withLock('a', 'wrong', async () => 'saved')).rejects.toMatchObject({ status: 409 });
  });
  it('rejects an admitted save when its lock expires during streaming', async () => {
    const locks = new ClockedLocks();
    await locks.operate('file', 'LOCK', 'session');
    await expect(locks.withLock('file', 'session', async () => {
      locks.time += 30 * 60_000;
      await locks.assertWritable('file');
    })).rejects.toMatchObject({ status: 409 });
  });
  it.each(['', 'line\r\nbreak', 'unicode-đ', 'x'.repeat(1025)])('rejects unsafe or invalid header IDs (%#)', async lock => {
    await expect(new ClockedLocks().operate('file', 'LOCK', lock)).rejects.toMatchObject({ status: 400 });
  });
  it('accepts the protocol maximum of 1024 ASCII characters', async () => {
    expect((await new ClockedLocks().operate('file', 'LOCK', 'x'.repeat(1024))).status).toBe(200);
  });
  it('fails closed when production lock storage is missing', async () => {
    const locks = new FileEditLocksService(new ConfigService({ app: { nodeEnv: 'production' } }));
    await expect(locks.operate('file', 'LOCK', 'session')).rejects.toMatchObject({ status: 503 });
  });
  it('allows an unlocked save only for a previously empty document', async () => {
    const locks = new ClockedLocks();
    await expect(locks.withLock('file', undefined, async () => 'saved')).rejects.toMatchObject({ status: 409 });
    await expect(locks.withLock('file', undefined, async () => 'saved', true)).resolves.toBe('saved');
  });
});
