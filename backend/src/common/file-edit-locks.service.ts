import { BadRequestException, ConflictException, Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AsyncLocalStorage } from 'node:async_hooks';
import type Redis from 'ioredis';
import { createRedisConnection } from './redis-connection';

export type FileLockOperation = 'LOCK' | 'REFRESH_LOCK' | 'UNLOCK' | 'GET_LOCK';
export type FileLockResult = { status: 200 | 409; lock: string };
const TTL = 30 * 60_000;
const SCRIPT = `local current=redis.call('GET',KEYS[1]) or ''
local operation=ARGV[1]; local wanted=ARGV[2]; local old=ARGV[3]
if operation=='GET_LOCK' then return {200,current} end
if operation=='LOCK' then
 if old~='' then if current~=old then return {409,current} end
 elseif current~='' and current~=wanted then return {409,current} end
 redis.call('SET',KEYS[1],wanted,'PX',ARGV[4]); return {200,wanted}
end
if current=='' or current~=wanted then return {409,current} end
if operation=='UNLOCK' then redis.call('DEL',KEYS[1]); return {200,''} end
redis.call('PEXPIRE',KEYS[1],ARGV[4]); return {200,current}`;

/** File-scoped opaque WOPI locks; every authorized editor can use the same lock. */
@Injectable()
export class FileEditLocksService implements OnModuleDestroy {
  private redis?: Redis;
  private readonly local = new Map<string, { lock: string; expires: number }>();
  private readonly grants = new AsyncLocalStorage<{ fileId: string; lock: string }>();
  constructor(private readonly config: ConfigService) {}
  protected now(): number { return Date.now(); }
  private broker(): Redis | undefined {
    const url = this.config.get<string>('app.redisUrl');
    if (!url) {
      if (this.config.get('app.nodeEnv') === 'production') throw new ServiceUnavailableException('Office lock storage is unavailable.');
      return undefined;
    }
    if (!this.redis) {
      this.redis = createRedisConnection(url, { maxRetriesPerRequest: 1, connectTimeout: 3000, commandTimeout: 3000, retryStrategy: () => null });
      this.redis.on('error', () => undefined);
    }
    return this.redis;
  }
  async operate(fileId: string, operation: FileLockOperation, lock = '', oldLock = ''): Promise<FileLockResult> {
    if (!['LOCK', 'REFRESH_LOCK', 'UNLOCK', 'GET_LOCK'].includes(operation)) throw new BadRequestException('Unsupported Office lock operation.');
    if (operation !== 'GET_LOCK' && (!/^[\x20-\x7e]{1,1024}$/.test(lock) || (oldLock && !/^[\x20-\x7e]{1,1024}$/.test(oldLock)))) throw new BadRequestException('Office lock identifiers must contain 1–1024 printable ASCII characters.');
    const broker = this.broker();
    if (broker) {
      try {
        const result = await broker.eval(SCRIPT, 1, `haven:office:lock:${fileId}`, operation, lock, oldLock, TTL) as [number, string];
        return { status: Number(result[0]) as 200 | 409, lock: result[1] };
      } catch { throw new ServiceUnavailableException('Office lock storage is unavailable.'); }
    }
    let current = this.local.get(fileId);
    if (current && current.expires <= this.now()) { this.local.delete(fileId); current = undefined; }
    const held = current?.lock ?? '';
    if (operation === 'GET_LOCK') return { status: 200, lock: held };
    if (operation === 'LOCK') {
      if (oldLock ? held !== oldLock : held !== '' && held !== lock) return { status: 409, lock: held };
      this.local.set(fileId, { lock, expires: this.now() + TTL });
      return { status: 200, lock };
    }
    if (!held || held !== lock) return { status: 409, lock: held };
    if (operation === 'UNLOCK') this.local.delete(fileId);
    else this.local.set(fileId, { lock, expires: this.now() + TTL });
    return { status: 200, lock: operation === 'UNLOCK' ? '' : held };
  }
  async assertWritable(fileId: string): Promise<void> {
    const held = (await this.operate(fileId, 'GET_LOCK')).lock;
    const grant = this.grants.getStore();
    if (grant?.fileId === fileId && grant.lock && grant.lock !== held) throw new ConflictException({ errorCode: 'WOPI_LOCK_MISMATCH', message: 'The Office lock expired or changed during save.', lock: held });
    if (held && (grant?.fileId !== fileId || grant.lock !== held)) throw new ConflictException({ errorCode: 'FILE_WOPI_LOCKED', message: 'The file is being edited in Office.' });
  }
  async withLock<T>(fileId: string, lock: string | undefined, action: () => Promise<T>, allowUnlocked = false): Promise<T> {
    const held = (await this.operate(fileId, 'GET_LOCK')).lock;
    if ((!held && !allowUnlocked) || (held && held !== lock)) throw new ConflictException({ errorCode: 'WOPI_LOCK_MISMATCH', message: 'The Office lock is missing or no longer matches.', lock: held });
    return this.grants.run({ fileId, lock: held }, action);
  }
  onModuleDestroy(): void { this.redis?.disconnect(); }
}
