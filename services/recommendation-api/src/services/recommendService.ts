import { Pool } from 'pg';
import Redis from 'ioredis';
import { LLMGateway } from '@spearmint/llm-gateway';
import { FastifyBaseLogger } from 'fastify';
import {
  cacheKeyRecs,
  SYSTEM_PROMPTS,
  DEFAULT_MODELS,
  DEFAULT_TEMPERATURE,
  DEFAULT_MAX_TOKENS,
} from '@spearmint/shared';
import type { RecommendationItem, RecommendResponse, AuthContext } from '@spearmint/shared';

const RecommendationOutputSchema = {
  type: 'object',
  properties: {
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          reason: { type: 'string' },
          score: { type: 'number', minimum: 0, maximum: 1 },
        },
        required: ['id', 'name', 'reason', 'score'],
        additionalProperties: false,
      },
    },
  },
  required: ['recommendations'],
  additionalProperties: false,
} as const;

export function createRecommendService(deps: {
  db: Pool;
  redis: Redis;
  gateway: LLMGateway;
  log: FastifyBaseLogger;
}) {
  const { db, redis, gateway, log } = deps;

  return {
    async recommend(input: {
      query: string;
      tenantId: string;
      categoryId?: string;
      maxPriceCents?: number;
      limit: number;
      provider?: 'groq' | 'openai' | 'together';
      userId?: string;
      apiKeyId?: string;
    }): Promise<RecommendResponse> {
      const start = Date.now();
      const {
        query,
        tenantId,
        categoryId,
        maxPriceCents,
        limit = 10,
        provider: overrideProvider,
        userId,
        apiKeyId,
      } = input;

      // 1. Check response cache
      const filters = { categoryId, maxPriceCents, limit };
      const cacheKey = cacheKeyRecs(tenantId, query, filters);
      if (process.env.ENABLE_SEMANTIC_CACHE !== 'false') {
        const cached = await redis.get(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          return { ...parsed, cached: true, latencyMs: Date.now() - start };
        }
      }

      // 2. Build system prompt
      const systemPrompt = SYSTEM_PROMPTS.default;

      // 3. Fetch candidate products from catalog (structured pre-filter)
      const products = await fetchCatalogProducts(db, tenantId, {
        categoryId,
        maxPriceCents,
        limit: limit * 5,
      });

      if (products.length === 0) {
        return {
          recommendations: [],
          model: 'none',
          provider: overrideProvider ?? 'groq',
          latencyMs: Date.now() - start,
          cached: false,
          usage: { inputTokens: 0, outputTokens: 0, costCents: 0 },
        };
      }

      // 4. Build LLM request with catalog context
      const catalogContext = products
        .map(
          (p) =>
            `- id: ${p.id}, sku: ${p.sku}, name: ${p.name}, price: ${p.price_cents} ${p.currency}, tags: ${(p.tags as string[]).join(', ')}, description: ${p.description ?? ''}`
        )
        .join('\n');

      const messages = [
        { role: 'system' as const, content: systemPrompt },
        {
          role: 'user' as const,
          content: `Shopper query: "${query}"\n\nAvailable products (tenant ${tenantId}):\n${catalogContext}\n\nReturn up to ${limit} most relevant products as structured JSON.`,
        },
      ];

      // 5. Call LLM gateway with failover
      const llmRes = await gateway.chat({
        provider: overrideProvider,
        model: DEFAULT_MODELS.groq,
        messages,
        temperature: DEFAULT_TEMPERATURE,
        maxTokens: DEFAULT_MAX_TOKENS,
        structuredOutput: {
          schema: RecommendationOutputSchema,
          strict: false,
        },
        metadata: { tenantId, userId: userId ?? '', apiKeyId: apiKeyId ?? '' },
      });

      // 6. Parse structured output + match against catalog
      let recommendations: RecommendationItem[] = [];
      try {
        const parsed = llmRes.structured as { recommendations: Array<{ id: string; name: string; reason: string; score: number }> };
        const byId = new Map(products.map((p) => [p.id, p]));
        recommendations = parsed.recommendations
          .map((r) => {
            const product = byId.get(r.id);
            if (!product) return null;
            return {
              ...product,
              reason: r.reason,
              score: Math.max(0, Math.min(1, r.score ?? 0.5)),
            } as RecommendationItem;
          })
          .filter((r): r is RecommendationItem => r !== null)
          .slice(0, limit);
      } catch (err) {
        log.warn({ err, provider: llmRes.provider }, 'Failed to parse structured output; returning empty');
      }

      // 7. Estimate cost
      const costCents = estimateCostCents(
        llmRes.usage.inputTokens,
        llmRes.usage.outputTokens,
        llmRes.model
      );

      const response: RecommendResponse = {
        recommendations,
        model: llmRes.model,
        provider: llmRes.provider,
        latencyMs: Date.now() - start,
        cached: false,
        usage: { inputTokens: llmRes.usage.inputTokens, outputTokens: llmRes.usage.outputTokens, costCents },
      };

      // 8. Cache response
      if (process.env.ENABLE_SEMANTIC_CACHE !== 'false') {
        await redis.setex(cacheKey, 900, JSON.stringify(response));
      }

      // 9. Record usage event
      await recordUsageEvent(db, tenantId, apiKeyId, userId, 'recommendation_request', '/v1/recommend', costCents);

      return response;
    },
  };
}

async function fetchCatalogProducts(
  db: Pool,
  tenantId: string,
  opts: { categoryId?: string; maxPriceCents?: number; limit: number }
) {
  let sql = `
    SELECT id, tenant_id, category_id, sku, name, description, short_description,
           price_cents, currency, stock_quantity, is_active, is_featured, brand,
           tags, attributes, weight_grams, dimensions_cm,
           embedding_model, embedding_version, embedded_at,
           created_at, updated_at, deleted_at
    FROM products
    WHERE tenant_id = $1
      AND is_active = true
      AND deleted_at IS NULL
  `;
  const params: any[] = [tenantId];
  let paramIdx = 2;

  if (opts.categoryId) {
    sql += ` AND category_id = $${paramIdx++}`;
    params.push(opts.categoryId);
  }
  if (opts.maxPriceCents != null) {
    sql += ` AND price_cents <= $${paramIdx++}`;
    params.push(opts.maxPriceCents);
  }

  sql += ` ORDER BY is_featured DESC, price_cents ASC LIMIT $${paramIdx++}`;
  params.push(opts.limit);

  await db.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);

  const { rows } = await db.query(sql, params);
  await db.query("RESET app.current_tenant_id");
  return rows;
}

function estimateCostCents(inputTokens: number, outputTokens: number, model: string): number {
  const rates: Record<string, { in: number; out: number }> = {
    'llama-3.3-70b-versatile': { in: 0.5, out: 1.0 },
    'llama-3.1-8b-instant': { in: 0.1, out: 0.2 },
    'gpt-4o': { in: 2.5, out: 10.0 },
    'gpt-4o-mini': { in: 0.15, out: 0.6 },
    'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo': { in: 0.18, out: 0.18 },
  };
  const r = rates[model] ?? { in: 0.5, out: 1.0 };
  const costDollars = (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
  return Math.round(costDollars * 100);
}

async function recordUsageEvent(
  db: Pool,
  tenantId: string,
  apiKeyId: string | undefined,
  userId: string | undefined,
  eventType: string,
  endpoint: string | undefined,
  costCents: number
) {
  try {
    await db.query(
      `INSERT INTO usage_events (tenant_id, api_key_id, user_id, event_type, endpoint, cost_cents)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [tenantId, apiKeyId ?? null, userId ?? null, eventType, endpoint, costCents]
    );
  } catch (err) {
    (globalThis as any).log?.warn?.({ err }, 'Failed to record usage event');
  }
}
