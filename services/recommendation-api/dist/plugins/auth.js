"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authPlugin = void 0;
const fastify_plugin_1 = __importDefault(require("fastify-plugin"));
const clerk_sdk_node_1 = require("@clerk/clerk-sdk-node");
const argon2 = __importStar(require("argon2"));
const clerk = new clerk_sdk_node_1.Clerk({ secretKey: process.env.CLERK_SECRET_KEY });
exports.authPlugin = (0, fastify_plugin_1.default)(async function (fastify) {
    fastify.decorateRequest('clerkUser', null);
    fastify.decorateRequest('apiKey', null);
    fastify.decorateRequest('auth', null);
    fastify.addHook('onRequest', async (req, reply) => {
        console.log('[AUTH] onRequest start', Date.now());
        const authHeader = req.headers.authorization;
        const apiKeyHeader = req.headers['x-api-key'];
        // Path 1: Clerk JWT (customer auth)
        if (authHeader?.startsWith('Bearer ')) {
            const token = authHeader.slice(7);
            try {
                const { sessionClaims } = await clerk.sessions.verifySession(token);
                req.clerkUser = { userId: sessionClaims.sub, sessionId: sessionClaims.sid };
                req.auth = {
                    userId: sessionClaims.sub,
                    tenantId: sessionClaims.sub, // tenantId must be resolved from user in DB
                    scopes: ['recommendations:read'],
                };
                return;
            }
            catch (err) {
                fastify.log.warn({ err }, 'Clerk token verification failed');
                return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid Clerk session', statusCode: 401 } });
            }
        }
        // Path 2: API key (partner / M2M auth)
        if (apiKeyHeader) {
            try {
                const authCtx = await verifyApiKey(fastify, Array.isArray(apiKeyHeader) ? apiKeyHeader[0] : apiKeyHeader);
                req.apiKey = authCtx;
                req.auth = authCtx;
                return;
            }
            catch (err) {
                fastify.log.warn({ err }, 'API key verification failed');
                return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid API key', statusCode: 401 } });
            }
        }
        // No auth — public routes can still proceed; protected routes check later
    });
});
async function verifyApiKey(fastify, key) {
    const prefix = key.slice(0, 8);
    const client = await fastify.db.connect();
    try {
        const { rows } = await client.query(`SELECT id, tenant_id, name, key_hash, scopes, rate_limit, quota_daily, quota_used, expires_at, is_active
       FROM api_keys
       WHERE key_prefix = $1 AND is_active = true
         AND (expires_at IS NULL OR expires_at > now())`, [prefix]);
        if (rows.length === 0)
            throw new Error('Invalid API key');
        const record = rows[0];
        const valid = await argon2.verify(record.key_hash, key);
        if (!valid)
            throw new Error('Invalid API key');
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
            tenantId: record.tenant_id,
            apiKeyId: record.id,
            scopes: record.scopes ?? [],
        };
    }
    finally {
        client.release();
    }
}
//# sourceMappingURL=auth.js.map