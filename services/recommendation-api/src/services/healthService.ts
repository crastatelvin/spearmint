import { Pool } from 'pg';
import Redis from 'ioredis';
import { FastifyBaseLogger } from 'fastify';

export function createHealthService(deps: { db: Pool; redis: Redis; log: FastifyBaseLogger }) {
  const { db, redis, log } = deps;

  return {
    async buildHealthResponse(mode: 'live' | 'ready') {
      const checks: Record<string, { status: 'up' | 'down'; latencyMs?: number; error?: string }> = {};
      let overall: 'up' | 'down' = 'up';

      const dbStart = Date.now();
      try {
        await db.query('SELECT 1');
        checks.database = { status: 'up', latencyMs: Date.now() - dbStart };
      } catch (err) {
        checks.database = { status: 'down', error: (err as Error).message };
        overall = 'down';
      }

      if (mode === 'ready') {
        const redisStart = Date.now();
        try {
          await redis.ping();
          checks.redis = { status: 'up', latencyMs: Date.now() - redisStart };
        } catch (err) {
          checks.redis = { status: 'down', error: (err as Error).message };
          overall = 'down';
        }
      }

      return {
        status: overall,
        mode,
        timestamp: new Date().toISOString(),
        service: 'recommendation-api',
        version: '1.0.0',
        checks,
      };
    },
  };
}
