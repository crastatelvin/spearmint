import type { Pool as PoolType } from 'pg';
export declare const dbPlugin: (fastify: import("fastify").FastifyInstance<import("fastify").RawServerDefault, import("http").IncomingMessage, import("http").ServerResponse<import("http").IncomingMessage>, import("fastify").FastifyBaseLogger, import("fastify").FastifyTypeProviderDefault>) => Promise<void>;
declare module 'fastify' {
    interface FastifyInstance {
        db: PoolType;
    }
}
//# sourceMappingURL=db.d.ts.map