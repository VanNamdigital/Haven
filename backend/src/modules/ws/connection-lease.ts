import type Redis from 'ioredis';

// Redis TIME avoids lease disagreement between replicas. A heartbeat can renew
// an existing live lease only; after a crash/expiry it cannot reclaim a slot.
const CLAIM = `local t=redis.call('TIME'); local now=t[1]*1000+math.floor(t[2]/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now)
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) then return 0 end
redis.call('ZADD',KEYS[1],now+tonumber(ARGV[3]),ARGV[1]); redis.call('PEXPIRE',KEYS[1],tonumber(ARGV[3])*2); return 1`;
const RENEW = `local t=redis.call('TIME'); local now=t[1]*1000+math.floor(t[2]/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now)
if not redis.call('ZSCORE',KEYS[1],ARGV[1]) then return 0 end
redis.call('ZADD',KEYS[1],now+tonumber(ARGV[2]),ARGV[1]); redis.call('PEXPIRE',KEYS[1],tonumber(ARGV[2])*2); return 1`;

export class ConnectionLease {
  static readonly durationMs = 45_000;
  static readonly maxConnections = 5;

  private readonly localLeases = new Map<string, Map<string, number>>();

  constructor(private readonly redis?: Redis) {}

  private key(userId: string): string {
    return `haven:ws:connections:{${userId}}`;
  }

  async claim(userId: string, leaseId: string): Promise<boolean> {
    if (this.redis) {
      return (
        Number(
          await this.redis.eval(
            CLAIM,
            1,
            this.key(userId),
            leaseId,
            ConnectionLease.maxConnections,
            ConnectionLease.durationMs,
          ),
        ) === 1
      );
    }
    const now = Date.now();
    let userMap = this.localLeases.get(userId);
    if (!userMap) {
      userMap = new Map();
      this.localLeases.set(userId, userMap);
    }
    for (const [id, exp] of userMap.entries()) {
      if (exp <= now) userMap.delete(id);
    }
    if (userMap.size >= ConnectionLease.maxConnections) return false;
    userMap.set(leaseId, now + ConnectionLease.durationMs);
    return true;
  }

  async renew(userId: string, leaseId: string): Promise<boolean> {
    if (this.redis) {
      return (
        Number(
          await this.redis.eval(
            RENEW,
            1,
            this.key(userId),
            leaseId,
            ConnectionLease.durationMs,
          ),
        ) === 1
      );
    }
    const now = Date.now();
    const userMap = this.localLeases.get(userId);
    if (!userMap || (userMap.get(leaseId) ?? 0) <= now) {
      userMap?.delete(leaseId);
      return false;
    }
    userMap.set(leaseId, now + ConnectionLease.durationMs);
    return true;
  }

  async release(userId: string, leaseId: string): Promise<void> {
    if (this.redis) {
      await this.redis.zrem(this.key(userId), leaseId);
      return;
    }
    const userMap = this.localLeases.get(userId);
    if (userMap) {
      userMap.delete(leaseId);
      if (userMap.size === 0) this.localLeases.delete(userId);
    }
  }

  async getActiveCount(userId: string): Promise<number> {
    if (this.redis) {
      const nowResult = (await this.redis.time()) as unknown as [string | number, string | number];
      const now = Number(nowResult[0]) * 1000 + Math.floor(Number(nowResult[1]) / 1000);
      await this.redis.zremrangebyscore(this.key(userId), '-inf', now);
      return this.redis.zcard(this.key(userId));
    }
    const now = Date.now();
    const userMap = this.localLeases.get(userId);
    if (!userMap) return 0;
    for (const [id, exp] of userMap.entries()) {
      if (exp <= now) userMap.delete(id);
    }
    return userMap.size;
  }
}
