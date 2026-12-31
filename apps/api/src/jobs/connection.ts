import { Redis } from 'ioredis';

/**
 * Creates an ioredis client configured safely for BullMQ in native ESM.
 * - Sets maxRetriesPerRequest: null as required by BullMQ workers.
 * - Uses bounded exponential reconnect backoff.
 * - Enables TLS automatically for rediss:// URLs.
 * - Never logs credentials from the URL.
 */
export function createRedisClient(redisUrl: string): Redis {
  const parsed = new URL(redisUrl);
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use redis:// or rediss:// protocol.');
  }

  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    retryStrategy(times: number) {
      return Math.min(times * 250, 5000);
    }
  });
}
