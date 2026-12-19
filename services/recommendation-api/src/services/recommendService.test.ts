import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRecommendService } from '../services/recommendService';
import { Pool } from 'pg';
import Redis from 'ioredis';
import { LLMGateway } from '@spearmint/llm-gateway';

vi.mock('pg');
vi.mock('ioredis');
vi.mock('@spearmint/llm-gateway');

describe('RecommendService', () => {
  let mockDb: any;
  let mockRedis: any;
  let mockGateway: any;
  let mockLog: any;
  let service: any;

  beforeEach(() => {
    mockDb = {
      query: vi.fn(),
    };
    mockRedis = {
      get: vi.fn(),
      setex: vi.fn(),
    };
    mockGateway = {
      chat: vi.fn(),
    };
    mockLog = {
      warn: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
    };

    service = createRecommendService({
      db: mockDb,
      redis: mockRedis,
      gateway: mockGateway,
      log: mockLog,
    });

    // Mock global env
    process.env.ENABLE_SEMANTIC_CACHE = 'true';
    process.env.EMBEDDING_MODEL = 'text-embedding-3-small';
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns cached response when available', async () => {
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

    expect(result.cached).toBe(true);
    expect(result.recommendations).toEqual([]);
    expect(mockGateway.chat).not.toHaveBeenCalled();
  });

  it('fetches products and calls LLM when no cache', async () => {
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

    expect(result.cached).toBe(false);
    expect(result.recommendations.length).toBe(1);
    expect(result.recommendations[0].id).toBe('prod-1');
    expect(result.provider).toBe('groq');
    expect(mockGateway.chat).toHaveBeenCalled();
  });

  it('returns empty when no products found', async () => {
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

    expect(result.recommendations).toEqual([]);
    expect(result.model).toBe('none');
    expect(mockGateway.chat).not.toHaveBeenCalled();
  });
});
