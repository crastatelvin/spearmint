"use strict";
/* ----------------------------------------------------------------
   System prompts (versioned per provider / tier)
----------------------------------------------------------------- */
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMBEDDING_DIM = exports.EMBEDDING_MODEL = exports.DISTANCE_FN_SQL = exports.SYSTEM_PROMPTS = void 0;
exports.cacheKeyRecs = cacheKeyRecs;
exports.cacheKeyProduct = cacheKeyProduct;
exports.cacheKeyApiKey = cacheKeyApiKey;
exports.cacheKeyQuota = cacheKeyQuota;
exports.cacheKeyRateLimit = cacheKeyRateLimit;
exports.cacheKeySession = cacheKeySession;
exports.SYSTEM_PROMPTS = {
    default: `You are an expert product recommendation assistant.
Given a shopper's natural-language query and a product catalog, return the most relevant products as structured JSON.
For each recommended product include: id, sku, name, description, price_cents, currency, reason (a short human-readable explanation), and score (0-1 relevance).
Only recommend products that exist in the provided catalog. Do not invent products. Be concise.`,
    simple: `You are a product recommendation assistant. Return the best matching products from the catalog as JSON.
Each item: id, name, reason, score (0-1). Keep reasons under 20 words.`,
    detailed: `You are a premium product concierge. Analyze the shopper's needs against the full catalog and return ranked recommendations with detailed reasons, price justifications, and alternative suggestions.
Each item: id, sku, name, description, price_cents, currency, reason, score (0-1), alternatives (array of product ids).`,
};
exports.DISTANCE_FN_SQL = {
    cosine: '<=>',
    l2: '<->',
    ip: '<#>',
};
exports.EMBEDDING_MODEL = 'text-embedding-3-small';
exports.EMBEDDING_DIM = 1536;
/* ----------------------------------------------------------------
   Cache key helpers
----------------------------------------------------------------- */
function cacheKeyRecs(tenantId, query, filters) {
    const filterStr = JSON.stringify(filters);
    return `recs:${tenantId}:${Buffer.from(query + filterStr).toString('base64url')}`;
}
function cacheKeyProduct(productId) {
    return `product:${productId}`;
}
function cacheKeyApiKey(prefix) {
    return `api:key:${prefix}`;
}
function cacheKeyQuota(tenantId, date) {
    return `quota:${tenantId}:${date}`;
}
function cacheKeyRateLimit(identifier) {
    return `ratelimit:${identifier}`;
}
function cacheKeySession(sessionId) {
    return `session:${sessionId}`;
}
//# sourceMappingURL=constants.js.map