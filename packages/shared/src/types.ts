import { z } from 'zod';

/* ----------------------------------------------------------------
   Provider & model types
----------------------------------------------------------------- */

export type ProviderName = 'groq' | 'openai' | 'together';

export type LLMMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
};

export type JSONSchema = Record<string, unknown>;

export type StructuredOutputOptions = {
  schema: JSONSchema;
  strict?: boolean;
  mode?: 'json_schema' | 'json_object';
};

export type ToolDefinition = {
  name: string;
  description?: string;
  parameters: JSONSchema;
};

export type LLMRequest = {
  provider?: ProviderName;
  model?: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  structuredOutput?: StructuredOutputOptions;
  tools?: ToolDefinition[];
  toolChoice?: 'none' | 'auto' | 'required' | { name: string };
  metadata?: Record<string, string>;
};

export type LLMUsage = {
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
};

export type LLMResponse = {
  text: string;
  model: string;
  provider: ProviderName;
  usage: LLMUsage;
  latencyMs: number;
  structured?: unknown;
  toolCalls?: Array<{ name: string; arguments: unknown }>;
  finishReason: string;
  raw: unknown;
};

export type LLMError = Error & {
  provider: ProviderName;
  statusCode?: number;
  retryAfterMs?: number;
  isRateLimit: boolean;
  isTransient: boolean;
  isFatal: boolean;
};

export type ProviderHealth = {
  name: ProviderName;
  healthy: boolean;
  lastChecked: number;
  failureCount: number;
  cooldownUntil?: number;
  avgLatencyMs?: number;
  errorRate?: number;
};

export type LLMProvider = {
  readonly name: ProviderName;
  readonly isAvailable: () => boolean;
  readonly health: () => ProviderHealth;
  chat: (request: LLMRequest) => Promise<LLMResponse>;
  stream: (request: LLMRequest) => AsyncIterable<LLMResponse>;
  countTokens: (text: string, model?: string) => number;
  estimateCost: (inputTokens: number, outputTokens: number, model: string) => number;
};

/* ----------------------------------------------------------------
   Recommendation types
----------------------------------------------------------------- */

export type Product = {
  id: string;
  tenant_id: string;
  category_id?: string | null;
  sku: string;
  name: string;
  description?: string | null;
  short_description?: string | null;
  price_cents: number;
  currency: string;
  stock_quantity: number;
  is_active: boolean;
  is_featured: boolean;
  brand?: string | null;
  tags: string[];
  attributes: Record<string, unknown>;
  weight_grams?: number | null;
  dimensions_cm?: Record<string, number> | null;
  embedding?: number[];
  embedding_model?: string;
  embedding_version: number;
  embedded_at?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type RecommendationItem = Product & {
  reason: string;
  score: number;
};

export type RecommendRequest = {
  query: string;
  tenantId?: string;
  categoryId?: string;
  maxPriceCents?: number;
  limit?: number;
  provider?: ProviderName;
};

export type RecommendResponse = {
  recommendations: RecommendationItem[];
  model: string;
  provider: ProviderName;
  latencyMs: number;
  cached: boolean;
  usage: { inputTokens: number; outputTokens: number; costCents: number };
};

/* ----------------------------------------------------------------
   Auth & tenant types
----------------------------------------------------------------- */

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  plan: 'free' | 'pro' | 'enterprise';
  embedding_dim: number;
  distance_fn: 'cosine' | 'l2' | 'ip';
  is_active: boolean;
};

export type ApiKey = {
  id: string;
  tenant_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  rate_limit: number;
  quota_daily: number;
  quota_used: number;
  expires_at?: string | null;
  last_used_at?: string | null;
  is_active: boolean;
};

export type AuthContext = {
  userId?: string;
  tenantId: string;
  apiKeyId?: string;
  scopes: string[];
};

export type UsageEvent = {
  id: string;
  tenant_id: string;
  api_key_id?: string | null;
  user_id?: string | null;
  event_type: string;
  endpoint?: string | null;
  cost_cents: number;
  created_at: string;
};

/* ----------------------------------------------------------------
   Error codes
----------------------------------------------------------------- */

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMIT_EXCEEDED'
  | 'QUOTA_EXCEEDED'
  | 'PROVIDER_ERROR'
  | 'ALL_PROVIDERS_FAILED'
  | 'INTERNAL_ERROR';

export type AppError = {
  code: ErrorCode;
  message: string;
  statusCode: number;
  details?: Record<string, unknown>;
};

/* ----------------------------------------------------------------
   Plan config (rate limits / quotas / cost budgets)
----------------------------------------------------------------- */

export type PlanConfig = {
  rateLimitRpm: number;
  quotaDaily: number;
  maxRequestCostCents: number;
  embeddingDim: number;
};

export const PLAN_CONFIGS: Record<string, PlanConfig> = {
  free: {
    rateLimitRpm: 30,
    quotaDaily: 100,
    maxRequestCostCents: 5,
    embeddingDim: 1536,
  },
  pro: {
    rateLimitRpm: 300,
    quotaDaily: 5000,
    maxRequestCostCents: 50,
    embeddingDim: 1536,
  },
  enterprise: {
    rateLimitRpm: 5000,
    quotaDaily: 100000,
    maxRequestCostCents: 500,
    embeddingDim: 1536,
  },
};
