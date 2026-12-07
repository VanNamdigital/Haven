import { createRedisConnection } from './common/redis-connection';
const redis = createRedisConnection(process.env.REDIS_URL ?? '', { maxRetriesPerRequest: 1, connectTimeout: 3000, commandTimeout: 3000, retryStrategy: () => null });
redis.on('error', () => undefined);
const timer = setTimeout(() => { redis.disconnect(); process.exit(1); }, 5000);
async function check(): Promise<void> {
  try {
    const instance = process.env.HOSTNAME ?? process.env.COMPUTERNAME ?? '';
    const heartbeat = await redis.get(`dms:worker:heartbeat:${instance}`);
    if (!heartbeat || Date.now() - Date.parse(heartbeat) > 15000 || !Number.isFinite(Date.parse(heartbeat))) process.exitCode = 1;
  } catch { process.exitCode = 1; }
  finally { clearTimeout(timer); redis.disconnect(); }
}
void check();
