import fp from 'fastify-plugin';
import type { FastifyPluginAsync } from 'fastify';

const TOKEN_BUCKET_LUA = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refillRate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4] or 1)

local bucket = redis.call('HMGET', key, 'tokens', 'lastRefill')
local tokens = tonumber(bucket[1]) or capacity
local lastRefill = tonumber(bucket[2]) or now

local elapsed = math.max(0, now - lastRefill)
tokens = math.min(capacity, tokens + elapsed * refillRate)

if tokens >= requested then
  tokens = tokens - requested
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', now)
  redis.call('EXPIRE', key, 3600)
  return {1, tokens}
else
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', now)
  redis.call('EXPIRE', key, 3600)
  return {0, tokens}
end
`;

interface RateLimitConfig {
  capacity: number;
  refillRate: number; // tokens per second
}

const rateLimitPlugin: FastifyPluginAsync<RateLimitConfig> = async function (fastify, opts) {
  if (process.env.ENABLE_RATE_LIMITING === 'false') {
    fastify.log.info('Rate limiting disabled');
    return;
  }

  fastify.addHook('onRequest', async (req, reply) => {
    console.log('[RATELIMIT] hook start', Date.now());
    const auth = (req as any).auth;
    const identifier = auth?.apiKeyId ?? auth?.userId ?? req.ip;
    const key = `ratelimit:${identifier}`;

    // Per-tenant rate limit from plan config (default 30 rpm = 0.5 tokens/sec)
    const capacity = opts.capacity ?? 30;
    const refillRate = opts.refillRate ?? 0.5;
    const now = Date.now() / 1000;

    let allowed = true;
    let remaining = capacity;
    try {
      const [resAllowed, resRemaining] = (await Promise.race([
        fastify.redis.eval(
          TOKEN_BUCKET_LUA,
          1,
          key,
          capacity,
          refillRate,
          now,
          1
        ),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('rate limit redis timeout')),
            500
          )
        ),
      ])) as [number, number];
      console.log('[RATELIMIT] redis.eval resolved', Date.now(), resAllowed, resRemaining);
      allowed = resAllowed === 1;
      remaining = resRemaining;
    } catch (err) {
      console.log('[RATELIMIT] catch fired', Date.now(), (err as Error).message);
      fastify.log.warn(
        { err },
        'Redis unavailable for rate limiting; failing open'
      );
    }
    console.log('[RATELIMIT] hook end', Date.now());

    reply.header('X-RateLimit-Limit', String(capacity));
    reply.header('X-RateLimit-Remaining', String(Math.floor(remaining)));

    if (!allowed) {
      reply.header('Retry-After', String(Math.ceil(1 / refillRate)));
      return reply.status(429).send({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests',
          statusCode: 429,
          retryAfter: Math.ceil(1 / refillRate),
        },
      });
    }
  });
};

export default rateLimitPlugin;

declare module 'fastify' {
  interface FastifyInstance {
    rateLimit?: (opts: RateLimitConfig) => void;
  }
}
