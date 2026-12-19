import { z } from 'zod';
import type { ProviderName } from './types';

/* ----------------------------------------------------------------
   Recommend request validation
----------------------------------------------------------------- */

export const RecommendRequestSchema = z.object({
  query: z.string().min(1).max(500),
  tenantId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  maxPriceCents: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(50).default(10),
  provider: z.enum(['groq', 'openai', 'together']).optional(),
});

export type RecommendRequestInput = z.infer<typeof RecommendRequestSchema>;

/* ----------------------------------------------------------------
   Catalog product (input/output)
----------------------------------------------------------------- */

export const ProductInputSchema = z.object({
  tenant_id: z.string().uuid(),
  category_id: z.string().uuid().optional().nullable(),
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(255),
  description: z.string().optional().nullable(),
  short_description: z.string().optional().nullable(),
  price_cents: z.number().int().nonnegative(),
  currency: z.string().length(3).default('USD'),
  stock_quantity: z.number().int().nonnegative().default(0),
  is_active: z.boolean().default(true),
  is_featured: z.boolean().default(false),
  brand: z.string().optional().nullable(),
  tags: z.array(z.string()).default([]),
  attributes: z.record(z.string(), z.unknown()).default({}),
  weight_grams: z.number().int().nonnegative().optional().nullable(),
  dimensions_cm: z.record(z.string(), z.number()).optional().nullable(),
});

export type ProductInput = z.infer<typeof ProductInputSchema>;

export const ProductUpdateSchema = ProductInputSchema.partial();

/* ----------------------------------------------------------------
   Tenant
----------------------------------------------------------------- */

export const TenantInputSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(100),
  plan: z.enum(['free', 'pro', 'enterprise']).default('free'),
});

export type TenantInput = z.infer<typeof TenantInputSchema>;

/* ----------------------------------------------------------------
   API key
----------------------------------------------------------------- */

export const ApiKeyInputSchema = z.object({
  tenant_id: z.string().uuid(),
  name: z.string().min(1).max(255),
  scopes: z.array(z.string()).default(['recommendations:read']),
  rate_limit: z.number().int().nonnegative().default(100),
  quota_daily: z.number().int().nonnegative().default(10000),
  expires_at: z.string().datetime().optional().nullable(),
});

export type ApiKeyInput = z.infer<typeof ApiKeyInputSchema>;

/* ----------------------------------------------------------------
   Generic API error response
----------------------------------------------------------------- */

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    statusCode: z.number(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

/* ----------------------------------------------------------------
   Health response
----------------------------------------------------------------- */

export const ProviderHealthSchema = z.object({
  name: z.string(),
  healthy: z.boolean(),
  lastChecked: z.number(),
  failureCount: z.number(),
});

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  checks: z.array(
    z.object({
      name: z.string(),
      status: z.enum(['ok', 'degraded', 'down']),
      latencyMs: z.number().optional(),
      message: z.string().optional(),
    })
  ),
  timestamp: z.number(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/* ----------------------------------------------------------------
   Provider override constants
----------------------------------------------------------------- */

export const DEFAULT_PROVIDER_ORDER: ProviderName[] = ['groq', 'openai', 'together'];
export const DEFAULT_MODELS: Record<ProviderName, string> = {
  groq: 'llama-3.3-70b-versatile',
  openai: 'gpt-4o-mini',
  together: 'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo',
};

export const DEFAULT_TEMPERATURE = 0.3;
export const DEFAULT_MAX_TOKENS = 1000;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;
