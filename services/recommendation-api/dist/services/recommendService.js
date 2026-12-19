"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRecommendService = createRecommendService;
const shared_1 = require("@spearmint/shared");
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
};
function createRecommendService(deps) {
    const { db, redis, gateway, log } = deps;
    return {
        async recommend(input) {
            const start = Date.now();
            const { query, tenantId, categoryId, maxPriceCents, limit = 10, provider: overrideProvider, userId, apiKeyId, } = input;
            // 1. Check response cache
            const filters = { categoryId, maxPriceCents, limit };
            const cacheKey = (0, shared_1.cacheKeyRecs)(tenantId, query, filters);
            if (process.env.ENABLE_SEMANTIC_CACHE !== 'false') {
                const cached = await redis.get(cacheKey);
                if (cached) {
                    const parsed = JSON.parse(cached);
                    return { ...parsed, cached: true, latencyMs: Date.now() - start };
                }
            }
            // 2. Build system prompt
            const systemPrompt = shared_1.SYSTEM_PROMPTS.default;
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
                .map((p) => `- id: ${p.id}, sku: ${p.sku}, name: ${p.name}, price: ${p.price_cents} ${p.currency}, tags: ${p.tags.join(', ')}, description: ${p.description ?? ''}`)
                .join('\n');
            const messages = [
                { role: 'system', content: systemPrompt },
                {
                    role: 'user',
                    content: `Shopper query: "${query}"\n\nAvailable products (tenant ${tenantId}):\n${catalogContext}\n\nReturn up to ${limit} most relevant products as structured JSON.`,
                },
            ];
            // 5. Call LLM gateway with failover
            const llmRes = await gateway.chat({
                provider: overrideProvider,
                model: shared_1.DEFAULT_MODELS.groq,
                messages,
                temperature: shared_1.DEFAULT_TEMPERATURE,
                maxTokens: shared_1.DEFAULT_MAX_TOKENS,
                structuredOutput: {
                    schema: RecommendationOutputSchema,
                    strict: false,
                },
                metadata: { tenantId, userId: userId ?? '', apiKeyId: apiKeyId ?? '' },
            });
            // 6. Parse structured output + match against catalog
            let recommendations = [];
            try {
                const parsed = llmRes.structured;
                const byId = new Map(products.map((p) => [p.id, p]));
                recommendations = parsed.recommendations
                    .map((r) => {
                    const product = byId.get(r.id);
                    if (!product)
                        return null;
                    return {
                        ...product,
                        reason: r.reason,
                        score: Math.max(0, Math.min(1, r.score ?? 0.5)),
                    };
                })
                    .filter((r) => r !== null)
                    .slice(0, limit);
            }
            catch (err) {
                log.warn({ err, provider: llmRes.provider }, 'Failed to parse structured output; returning empty');
            }
            // 7. Estimate cost
            const costCents = estimateCostCents(llmRes.usage.inputTokens, llmRes.usage.outputTokens, llmRes.model);
            const response = {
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
async function fetchCatalogProducts(db, tenantId, opts) {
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
    const params = [tenantId];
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
function estimateCostCents(inputTokens, outputTokens, model) {
    const rates = {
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
async function recordUsageEvent(db, tenantId, apiKeyId, userId, eventType, endpoint, costCents) {
    try {
        await db.query(`INSERT INTO usage_events (tenant_id, api_key_id, user_id, event_type, endpoint, cost_cents)
       VALUES ($1, $2, $3, $4, $5, $6)`, [tenantId, apiKeyId ?? null, userId ?? null, eventType, endpoint, costCents]);
    }
    catch (err) {
        globalThis.log?.warn?.({ err }, 'Failed to record usage event');
    }
}
//# sourceMappingURL=recommendService.js.map