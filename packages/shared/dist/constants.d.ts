export declare const SYSTEM_PROMPTS: Record<string, string>;
export declare const DISTANCE_FN_SQL: Record<string, string>;
export declare const EMBEDDING_MODEL = "text-embedding-3-small";
export declare const EMBEDDING_DIM = 1536;
export declare function cacheKeyRecs(tenantId: string, query: string, filters: Record<string, unknown>): string;
export declare function cacheKeyProduct(productId: string): string;
export declare function cacheKeyApiKey(prefix: string): string;
export declare function cacheKeyQuota(tenantId: string, date: string): string;
export declare function cacheKeyRateLimit(identifier: string): string;
export declare function cacheKeySession(sessionId: string): string;
//# sourceMappingURL=constants.d.ts.map