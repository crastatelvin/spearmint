import type { FastifyPluginAsync } from 'fastify';
interface RateLimitConfig {
    capacity: number;
    refillRate: number;
}
declare const rateLimitPlugin: FastifyPluginAsync<RateLimitConfig>;
export default rateLimitPlugin;
declare module 'fastify' {
    interface FastifyInstance {
        rateLimit?: (opts: RateLimitConfig) => void;
    }
}
//# sourceMappingURL=rateLimit.d.ts.map