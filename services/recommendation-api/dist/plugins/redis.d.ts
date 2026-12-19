import Redis from 'ioredis';
export declare const redisPlugin: (fastify: import("fastify").FastifyInstance<import("fastify").RawServerDefault, import("http").IncomingMessage, import("http").ServerResponse<import("http").IncomingMessage>, import("fastify").FastifyBaseLogger, import("fastify").FastifyTypeProviderDefault>) => Promise<void>;
declare module 'fastify' {
    interface FastifyInstance {
        redis: Redis;
    }
}
//# sourceMappingURL=redis.d.ts.map