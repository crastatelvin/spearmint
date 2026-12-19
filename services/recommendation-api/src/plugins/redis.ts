import fp from 'fastify-plugin';
import Redis from 'ioredis';

export const redisPlugin = fp(async function (fastify) {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

  redis.on('connect', () => {
    fastify.log.info({ host: process.env.REDIS_URL }, 'Redis connected');
  });
  redis.on('error', (err) => {
    fastify.log.error(err, 'Redis error');
  });

  await redis.connect().catch((err) => {
    fastify.log.warn(err, 'Redis not available at startup; will retry on request');
  });

  fastify.decorate('redis', redis);
  fastify.addHook('onClose', () => redis.quit());
});

declare module 'fastify' {
  interface FastifyInstance {
    redis: Redis;
  }
}
