import { Pool } from 'pg';
import Redis from 'ioredis';
import { FastifyBaseLogger } from 'fastify';
export declare function createEmbeddingService(deps: {
    db: Pool;
    redis: Redis;
    log: FastifyBaseLogger;
}): {
    generateEmbedding(productId: string, force?: boolean): Promise<any>;
    generateBatch(productIds: string[], force?: boolean): Promise<any[]>;
};
//# sourceMappingURL=embeddingService.d.ts.map