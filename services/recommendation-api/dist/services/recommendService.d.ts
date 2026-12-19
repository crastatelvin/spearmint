import { Pool } from 'pg';
import Redis from 'ioredis';
import { LLMGateway } from '@spearmint/llm-gateway';
import { FastifyBaseLogger } from 'fastify';
import type { RecommendResponse } from '@spearmint/shared';
export declare function createRecommendService(deps: {
    db: Pool;
    redis: Redis;
    gateway: LLMGateway;
    log: FastifyBaseLogger;
}): {
    recommend(input: {
        query: string;
        tenantId: string;
        categoryId?: string;
        maxPriceCents?: number;
        limit: number;
        provider?: "groq" | "openai" | "together";
        userId?: string;
        apiKeyId?: string;
    }): Promise<RecommendResponse>;
};
//# sourceMappingURL=recommendService.d.ts.map