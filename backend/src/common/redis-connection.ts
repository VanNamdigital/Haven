import Redis, { type RedisOptions } from 'ioredis';
import { readFileSync } from 'node:fs';

/** Shared by queues, pub/sub, health and per-pod heartbeat probes. */
export function createRedisConnection(url: string, options: RedisOptions = {}): Redis {
  const hosts = process.env.REDIS_SENTINELS?.trim();
  if (!hosts) return new Redis(url, options);
  const sentinels = hosts.split(',').map(value => {
    const address = new URL(`tcp://${value.trim()}`);
    if (!address.hostname || !address.port || address.username || address.password || address.pathname || address.search || address.hash) throw new Error('Invalid Redis Sentinel address.');
    return { host: address.hostname.replace(/^\[|\]$/g, ''), port: Number(address.port) };
  });
  if (sentinels.length < 3 || new Set(sentinels.map(item => `${item.host}:${item.port}`)).size !== sentinels.length || !process.env.REDIS_SENTINEL_MASTER) throw new Error('Configure three distinct Sentinels and a master name.');
  const credentials = new URL(url);
  if (!['redis:', 'rediss:'].includes(credentials.protocol) || !/^\/?\d*$/.test(credentials.pathname)) throw new Error('Invalid Redis credentials/database URL.');
  const db = Number(credentials.pathname.slice(1) || 0);
  if (!Number.isSafeInteger(db) || db < 0) throw new Error('Invalid Redis database.');
  const secure = process.env.REDIS_SENTINEL_TLS === 'true';
  return new Redis({ ...options, sentinels, name: process.env.REDIS_SENTINEL_MASTER, role: 'master',
    username: credentials.username ? decodeURIComponent(credentials.username) : undefined,
    password: credentials.password ? decodeURIComponent(credentials.password) : undefined,
    db,
    sentinelPassword: process.env.REDIS_SENTINEL_PASSWORD || undefined,
    ...(secure ? { tls: { rejectUnauthorized: true, ...(process.env.REDIS_TLS_CA_FILE ? { ca: readFileSync(process.env.REDIS_TLS_CA_FILE, 'utf8') } : {}) }, enableTLSForSentinelMode: true } : {}),
  });
}
