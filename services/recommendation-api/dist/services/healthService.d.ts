import { Pool } from 'pg';
import Redis from 'ioredis';
import { FastifyBaseLogger } from 'fastify';
export declare function createHealthService(deps: {
    db: Pool;
    redis: Redis;
    log: FastifyBaseLogger;
}): {
    buildHealthResponse(mode: "live" | "ready"): Promise<{
        status: "up" | "down";
        mode: "ready" | "live";
        timestamp: string;
        service: string;
        version: string;
        checks: Record<string, {
            status: "up" | "down";
            latencyMs?: number;
            error?: string;
        }>;
    }>;
};
//# sourceMappingURL=healthService.d.ts.map