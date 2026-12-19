"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_LIMIT = exports.DEFAULT_LIMIT = exports.DEFAULT_MAX_TOKENS = exports.DEFAULT_TEMPERATURE = exports.DEFAULT_MODELS = exports.DEFAULT_PROVIDER_ORDER = exports.HealthResponseSchema = exports.ProviderHealthSchema = exports.ErrorResponseSchema = exports.ApiKeyInputSchema = exports.TenantInputSchema = exports.ProductUpdateSchema = exports.ProductInputSchema = exports.RecommendRequestSchema = void 0;
const zod_1 = require("zod");
/* ----------------------------------------------------------------
   Recommend request validation
----------------------------------------------------------------- */
exports.RecommendRequestSchema = zod_1.z.object({
    query: zod_1.z.string().min(1).max(500),
    tenantId: zod_1.z.string().uuid().optional(),
    categoryId: zod_1.z.string().uuid().optional(),
    maxPriceCents: zod_1.z.number().int().nonnegative().optional(),
    limit: zod_1.z.number().int().min(1).max(50).default(10),
    provider: zod_1.z.enum(['groq', 'openai', 'together']).optional(),
});
/* ----------------------------------------------------------------
   Catalog product (input/output)
----------------------------------------------------------------- */
exports.ProductInputSchema = zod_1.z.object({
    tenant_id: zod_1.z.string().uuid(),
    category_id: zod_1.z.string().uuid().optional().nullable(),
    sku: zod_1.z.string().min(1).max(100),
    name: zod_1.z.string().min(1).max(255),
    description: zod_1.z.string().optional().nullable(),
    short_description: zod_1.z.string().optional().nullable(),
    price_cents: zod_1.z.number().int().nonnegative(),
    currency: zod_1.z.string().length(3).default('USD'),
    stock_quantity: zod_1.z.number().int().nonnegative().default(0),
    is_active: zod_1.z.boolean().default(true),
    is_featured: zod_1.z.boolean().default(false),
    brand: zod_1.z.string().optional().nullable(),
    tags: zod_1.z.array(zod_1.z.string()).default([]),
    attributes: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).default({}),
    weight_grams: zod_1.z.number().int().nonnegative().optional().nullable(),
    dimensions_cm: zod_1.z.record(zod_1.z.string(), zod_1.z.number()).optional().nullable(),
});
exports.ProductUpdateSchema = exports.ProductInputSchema.partial();
/* ----------------------------------------------------------------
   Tenant
----------------------------------------------------------------- */
exports.TenantInputSchema = zod_1.z.object({
    name: zod_1.z.string().min(1).max(255),
    slug: zod_1.z.string().min(1).max(100),
    plan: zod_1.z.enum(['free', 'pro', 'enterprise']).default('free'),
});
/* ----------------------------------------------------------------
   API key
----------------------------------------------------------------- */
exports.ApiKeyInputSchema = zod_1.z.object({
    tenant_id: zod_1.z.string().uuid(),
    name: zod_1.z.string().min(1).max(255),
    scopes: zod_1.z.array(zod_1.z.string()).default(['recommendations:read']),
    rate_limit: zod_1.z.number().int().nonnegative().default(100),
    quota_daily: zod_1.z.number().int().nonnegative().default(10000),
    expires_at: zod_1.z.string().datetime().optional().nullable(),
});
/* ----------------------------------------------------------------
   Generic API error response
----------------------------------------------------------------- */
exports.ErrorResponseSchema = zod_1.z.object({
    error: zod_1.z.object({
        code: zod_1.z.string(),
        message: zod_1.z.string(),
        statusCode: zod_1.z.number(),
        details: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
    }),
});
/* ----------------------------------------------------------------
   Health response
----------------------------------------------------------------- */
exports.ProviderHealthSchema = zod_1.z.object({
    name: zod_1.z.string(),
    healthy: zod_1.z.boolean(),
    lastChecked: zod_1.z.number(),
    failureCount: zod_1.z.number(),
});
exports.HealthResponseSchema = zod_1.z.object({
    status: zod_1.z.enum(['ok', 'degraded', 'down']),
    checks: zod_1.z.array(zod_1.z.object({
        name: zod_1.z.string(),
        status: zod_1.z.enum(['ok', 'degraded', 'down']),
        latencyMs: zod_1.z.number().optional(),
        message: zod_1.z.string().optional(),
    })),
    timestamp: zod_1.z.number(),
});
/* ----------------------------------------------------------------
   Provider override constants
----------------------------------------------------------------- */
exports.DEFAULT_PROVIDER_ORDER = ['groq', 'openai', 'together'];
exports.DEFAULT_MODELS = {
    groq: 'llama-3.3-70b-versatile',
    openai: 'gpt-4o-mini',
    together: 'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo',
};
exports.DEFAULT_TEMPERATURE = 0.3;
exports.DEFAULT_MAX_TOKENS = 1000;
exports.DEFAULT_LIMIT = 10;
exports.MAX_LIMIT = 50;
//# sourceMappingURL=schemas.js.map