"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const recommendService_1 = require("../services/recommendService");
vitest_1.vi.mock('pg');
vitest_1.vi.mock('ioredis');
vitest_1.vi.mock('@spearmint/llm-gateway');
(0, vitest_1.describe)('RecommendService', () => {
    let mockDb;
    let mockRedis;
    let mockGateway;
    let mockLog;
    let service;
    (0, vitest_1.beforeEach)(() => {
        mockDb = {
            query: vitest_1.vi.fn(),
        };
        mockRedis = {
            get: vitest_1.vi.fn(),
            setex: vitest_1.vi.fn(),
        };
        mockGateway = {
            chat: vitest_1.vi.fn(),
        };
        mockLog = {
            warn: vitest_1.vi.fn(),
            info: vitest_1.vi.fn(),
            error: vitest_1.vi.fn(),
        };
        service = (0, recommendService_1.createRecommendService)({
            db: mockDb,
            redis: mockRedis,
            gateway: mockGateway,
            log: mockLog,
        });
        // Mock global env
        process.env.ENABLE_SEMANTIC_CACHE = 'true';
        process.env.EMBEDDING_MODEL = 'text-embedding-3-small';
    });
    (0, vitest_1.afterEach)(() => {
        vitest_1.vi.clearAllMocks();
    });
    (0, vitest_1.it)('returns cached response when available', async () => {
        const cachedResponse = {
            recommendations: [],
            model: 'test',
            provider: 'groq',
            latencyMs: 10,
            cached: true,
            usage: { inputTokens: 0, outputTokens: 0, costCents: 0 },
        };
        mockRedis.get.mockResolvedValue(JSON.stringify(cachedResponse));
        const result = await service.recommend({
            query: 'test query',
            tenantId: 'tenant-1',
            limit: 10,
        });
        (0, vitest_1.expect)(result.cached).toBe(true);
        (0, vitest_1.expect)(result.recommendations).toEqual([]);
        (0, vitest_1.expect)(mockGateway.chat).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('fetches products and calls LLM when no cache', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockDb.query
            .mockResolvedValueOnce({ rows: [] }) // set_config
            .mockResolvedValueOnce({ rows: [
                { id: 'prod-1', sku: 'SKU-1', name: 'Test Product', price_cents: 1000, currency: 'USD', tags: [], description: '' },
            ] }) // fetch products
            .mockResolvedValueOnce({ rows: [] }); // RESET
        mockGateway.chat.mockResolvedValue({
            model: 'llama-3.3-70b-versatile',
            provider: 'groq',
            usage: { inputTokens: 100, outputTokens: 50 },
            structured: {
                recommendations: [{ id: 'prod-1', name: 'Test Product', reason: 'Great match', score: 0.9 }],
            },
        });
        mockRedis.setex.mockResolvedValue('OK');
        mockDb.query.mockResolvedValueOnce({ rows: [] }); // usage event
        const result = await service.recommend({
            query: 'test query',
            tenantId: 'tenant-1',
            limit: 10,
        });
        (0, vitest_1.expect)(result.cached).toBe(false);
        (0, vitest_1.expect)(result.recommendations.length).toBe(1);
        (0, vitest_1.expect)(result.recommendations[0].id).toBe('prod-1');
        (0, vitest_1.expect)(result.provider).toBe('groq');
        (0, vitest_1.expect)(mockGateway.chat).toHaveBeenCalled();
    });
    (0, vitest_1.it)('returns empty when no products found', async () => {
        mockRedis.get.mockResolvedValue(null);
        mockDb.query
            .mockResolvedValueOnce({ rows: [] }) // set_config
            .mockResolvedValueOnce({ rows: [] }) // fetch products
            .mockResolvedValueOnce({ rows: [] }); // RESET
        const result = await service.recommend({
            query: 'test query',
            tenantId: 'tenant-1',
            limit: 10,
        });
        (0, vitest_1.expect)(result.recommendations).toEqual([]);
        (0, vitest_1.expect)(result.model).toBe('none');
        (0, vitest_1.expect)(mockGateway.chat).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=recommendService.test.js.map