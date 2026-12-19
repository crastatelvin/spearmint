import { z } from 'zod';
import type { ProviderName } from './types';
export declare const RecommendRequestSchema: z.ZodObject<{
    query: z.ZodString;
    tenantId: z.ZodOptional<z.ZodString>;
    categoryId: z.ZodOptional<z.ZodString>;
    maxPriceCents: z.ZodOptional<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
    provider: z.ZodOptional<z.ZodEnum<["groq", "openai", "together"]>>;
}, "strip", z.ZodTypeAny, {
    query: string;
    limit: number;
    tenantId?: string | undefined;
    categoryId?: string | undefined;
    maxPriceCents?: number | undefined;
    provider?: "groq" | "openai" | "together" | undefined;
}, {
    query: string;
    tenantId?: string | undefined;
    categoryId?: string | undefined;
    maxPriceCents?: number | undefined;
    limit?: number | undefined;
    provider?: "groq" | "openai" | "together" | undefined;
}>;
export type RecommendRequestInput = z.infer<typeof RecommendRequestSchema>;
export declare const ProductInputSchema: z.ZodObject<{
    tenant_id: z.ZodString;
    category_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    sku: z.ZodString;
    name: z.ZodString;
    description: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    short_description: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    price_cents: z.ZodNumber;
    currency: z.ZodDefault<z.ZodString>;
    stock_quantity: z.ZodDefault<z.ZodNumber>;
    is_active: z.ZodDefault<z.ZodBoolean>;
    is_featured: z.ZodDefault<z.ZodBoolean>;
    brand: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    tags: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    attributes: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    weight_grams: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
    dimensions_cm: z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>>;
}, "strip", z.ZodTypeAny, {
    tenant_id: string;
    sku: string;
    name: string;
    price_cents: number;
    currency: string;
    stock_quantity: number;
    is_active: boolean;
    is_featured: boolean;
    tags: string[];
    attributes: Record<string, unknown>;
    category_id?: string | null | undefined;
    description?: string | null | undefined;
    short_description?: string | null | undefined;
    brand?: string | null | undefined;
    weight_grams?: number | null | undefined;
    dimensions_cm?: Record<string, number> | null | undefined;
}, {
    tenant_id: string;
    sku: string;
    name: string;
    price_cents: number;
    category_id?: string | null | undefined;
    description?: string | null | undefined;
    short_description?: string | null | undefined;
    currency?: string | undefined;
    stock_quantity?: number | undefined;
    is_active?: boolean | undefined;
    is_featured?: boolean | undefined;
    brand?: string | null | undefined;
    tags?: string[] | undefined;
    attributes?: Record<string, unknown> | undefined;
    weight_grams?: number | null | undefined;
    dimensions_cm?: Record<string, number> | null | undefined;
}>;
export type ProductInput = z.infer<typeof ProductInputSchema>;
export declare const ProductUpdateSchema: z.ZodObject<{
    tenant_id: z.ZodOptional<z.ZodString>;
    category_id: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    sku: z.ZodOptional<z.ZodString>;
    name: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    short_description: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    price_cents: z.ZodOptional<z.ZodNumber>;
    currency: z.ZodOptional<z.ZodDefault<z.ZodString>>;
    stock_quantity: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    is_active: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    is_featured: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    brand: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    tags: z.ZodOptional<z.ZodDefault<z.ZodArray<z.ZodString, "many">>>;
    attributes: z.ZodOptional<z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>>;
    weight_grams: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodNumber>>>;
    dimensions_cm: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>>>;
}, "strip", z.ZodTypeAny, {
    tenant_id?: string | undefined;
    category_id?: string | null | undefined;
    sku?: string | undefined;
    name?: string | undefined;
    description?: string | null | undefined;
    short_description?: string | null | undefined;
    price_cents?: number | undefined;
    currency?: string | undefined;
    stock_quantity?: number | undefined;
    is_active?: boolean | undefined;
    is_featured?: boolean | undefined;
    brand?: string | null | undefined;
    tags?: string[] | undefined;
    attributes?: Record<string, unknown> | undefined;
    weight_grams?: number | null | undefined;
    dimensions_cm?: Record<string, number> | null | undefined;
}, {
    tenant_id?: string | undefined;
    category_id?: string | null | undefined;
    sku?: string | undefined;
    name?: string | undefined;
    description?: string | null | undefined;
    short_description?: string | null | undefined;
    price_cents?: number | undefined;
    currency?: string | undefined;
    stock_quantity?: number | undefined;
    is_active?: boolean | undefined;
    is_featured?: boolean | undefined;
    brand?: string | null | undefined;
    tags?: string[] | undefined;
    attributes?: Record<string, unknown> | undefined;
    weight_grams?: number | null | undefined;
    dimensions_cm?: Record<string, number> | null | undefined;
}>;
export declare const TenantInputSchema: z.ZodObject<{
    name: z.ZodString;
    slug: z.ZodString;
    plan: z.ZodDefault<z.ZodEnum<["free", "pro", "enterprise"]>>;
}, "strip", z.ZodTypeAny, {
    name: string;
    slug: string;
    plan: "free" | "pro" | "enterprise";
}, {
    name: string;
    slug: string;
    plan?: "free" | "pro" | "enterprise" | undefined;
}>;
export type TenantInput = z.infer<typeof TenantInputSchema>;
export declare const ApiKeyInputSchema: z.ZodObject<{
    tenant_id: z.ZodString;
    name: z.ZodString;
    scopes: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    rate_limit: z.ZodDefault<z.ZodNumber>;
    quota_daily: z.ZodDefault<z.ZodNumber>;
    expires_at: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    tenant_id: string;
    name: string;
    scopes: string[];
    rate_limit: number;
    quota_daily: number;
    expires_at?: string | null | undefined;
}, {
    tenant_id: string;
    name: string;
    scopes?: string[] | undefined;
    rate_limit?: number | undefined;
    quota_daily?: number | undefined;
    expires_at?: string | null | undefined;
}>;
export type ApiKeyInput = z.infer<typeof ApiKeyInputSchema>;
export declare const ErrorResponseSchema: z.ZodObject<{
    error: z.ZodObject<{
        code: z.ZodString;
        message: z.ZodString;
        statusCode: z.ZodNumber;
        details: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
        statusCode: number;
        details?: Record<string, unknown> | undefined;
    }, {
        code: string;
        message: string;
        statusCode: number;
        details?: Record<string, unknown> | undefined;
    }>;
}, "strip", z.ZodTypeAny, {
    error: {
        code: string;
        message: string;
        statusCode: number;
        details?: Record<string, unknown> | undefined;
    };
}, {
    error: {
        code: string;
        message: string;
        statusCode: number;
        details?: Record<string, unknown> | undefined;
    };
}>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
export declare const ProviderHealthSchema: z.ZodObject<{
    name: z.ZodString;
    healthy: z.ZodBoolean;
    lastChecked: z.ZodNumber;
    failureCount: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    name: string;
    healthy: boolean;
    lastChecked: number;
    failureCount: number;
}, {
    name: string;
    healthy: boolean;
    lastChecked: number;
    failureCount: number;
}>;
export declare const HealthResponseSchema: z.ZodObject<{
    status: z.ZodEnum<["ok", "degraded", "down"]>;
    checks: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        status: z.ZodEnum<["ok", "degraded", "down"]>;
        latencyMs: z.ZodOptional<z.ZodNumber>;
        message: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        status: "ok" | "degraded" | "down";
        name: string;
        message?: string | undefined;
        latencyMs?: number | undefined;
    }, {
        status: "ok" | "degraded" | "down";
        name: string;
        message?: string | undefined;
        latencyMs?: number | undefined;
    }>, "many">;
    timestamp: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    status: "ok" | "degraded" | "down";
    checks: {
        status: "ok" | "degraded" | "down";
        name: string;
        message?: string | undefined;
        latencyMs?: number | undefined;
    }[];
    timestamp: number;
}, {
    status: "ok" | "degraded" | "down";
    checks: {
        status: "ok" | "degraded" | "down";
        name: string;
        message?: string | undefined;
        latencyMs?: number | undefined;
    }[];
    timestamp: number;
}>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export declare const DEFAULT_PROVIDER_ORDER: ProviderName[];
export declare const DEFAULT_MODELS: Record<ProviderName, string>;
export declare const DEFAULT_TEMPERATURE = 0.3;
export declare const DEFAULT_MAX_TOKENS = 1000;
export declare const DEFAULT_LIMIT = 10;
export declare const MAX_LIMIT = 50;
//# sourceMappingURL=schemas.d.ts.map