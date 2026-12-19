import fp from 'fastify-plugin';
import { Clerk } from '@clerk/clerk-sdk-node';
import * as argon2 from 'argon2';
import type { AuthContext } from '@spearmint/shared';

const clerk = new (Clerk as any)({ secretKey: process.env.CLERK_SECRET_KEY });

export const authPlugin = fp(async function (fastify) {
  fastify.decorateRequest('clerkUser', null);
  fastify.decorateRequest('apiKey', null);
  fastify.decorateRequest('auth', null as AuthContext | null);

  fastify.addHook('onRequest', async (req, reply) => {
    console.log('[AUTH] onRequest start', Date.now());
    const authHeader = req.headers.authorization;
    const apiKeyHeader = req.headers['x-api-key'];

    // Path 1: Clerk JWT (customer auth)
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      try {
        const { sessionClaims } = await clerk.sessions.verifySession(token);
        (req as any).clerkUser = { userId: sessionClaims.sub, sessionId: sessionClaims.sid };
        (req as any).auth = {
          userId: sessionClaims.sub as string,
          tenantId: sessionClaims.sub as string, // tenantId must be resolved from user in DB
          scopes: ['recommendations:read'],
        };
        return;
      } catch (err) {
        fastify.log.warn({ err }, 'Clerk token verification failed');
        return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid Clerk session', statusCode: 401 } });
      }
    }

    // Path 2: API key (partner / M2M auth)
    if (apiKeyHeader) {
      try {
        const authCtx = await verifyApiKey(fastify, Array.isArray(apiKeyHeader) ? apiKeyHeader[0] : apiKeyHeader);
        (req as any).apiKey = authCtx;
        (req as any).auth = authCtx;
        return;
      } catch (err) {
        fastify.log.warn({ err }, 'API key verification failed');
        return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid API key', statusCode: 401 } });
      }
    }

    // No auth — public routes can still proceed; protected routes check later
  });
});

async function verifyApiKey(fastify: any, key: string): Promise<AuthContext> {
  const prefix = key.slice(0, 8);
  const client = await fastify.db.connect();
  try {
    const { rows } = await client.query(
      `SELECT id, tenant_id, name, key_hash, scopes, rate_limit, quota_daily, quota_used, expires_at, is_active
       FROM api_keys
       WHERE key_prefix = $1 AND is_active = true
         AND (expires_at IS NULL OR expires_at > now())`,
      [prefix]
    );
    if (rows.length === 0) throw new Error('Invalid API key');

    const record = rows[0];
    const valid = await argon2.verify(record.key_hash, key);
    if (!valid) throw new Error('Invalid API key');

    // Quota check
    const today = new Date().toISOString().slice(0, 10);
    const quotaKey = `quota:${record.tenant_id}:${today}`;
    const current = await fastify.redis.incrby(quotaKey, 1);
    await fastify.redis.expire(quotaKey, 86400);
    if (parseInt(current, 10) > record.quota_daily) {
      throw new Error('Daily quota exceeded');
    }

    // Update last_used_at
    await client.query('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [record.id]);

    return {
      userId: undefined,
      tenantId: record.tenant_id as string,
      apiKeyId: record.id as string,
      scopes: (record.scopes as string[]) ?? [],
    };
  } finally {
    client.release();
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    clerkUser: { userId: string; sessionId: string } | null;
    apiKey: AuthContext | null;
    auth: AuthContext | null;
  }
}
