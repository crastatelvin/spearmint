/* ----------------------------------------------------------------
   System prompts (versioned per provider / tier)
----------------------------------------------------------------- */

export const SYSTEM_PROMPTS: Record<string, string> = {
  default: `You are an expert product recommendation assistant.
Given a shopper's natural-language query and a product catalog, return the most relevant products as structured JSON.
For each recommended product include: id, sku, name, description, price_cents, currency, reason (a short human-readable explanation), and score (0-1 relevance).
Only recommend products that exist in the provided catalog. Do not invent products. Be concise.`,

  simple: `You are a product recommendation assistant. Return the best matching products from the catalog as JSON.
Each item: id, name, reason, score (0-1). Keep reasons under 20 words.`,

  detailed: `You are a premium product concierge. Analyze the shopper's needs against the full catalog and return ranked recommendations with detailed reasons, price justifications, and alternative suggestions.
Each item: id, sku, name, description, price_cents, currency, reason, score (0-1), alternatives (array of product ids).`,
};

export const DISTANCE_FN_SQL: Record<string, string> = {
  cosine: '<=>',
  l2: '<->',
  ip: '<#>',
};

export const EMBEDDING_MODEL = 'text-embedding-3-small';
export const EMBEDDING_DIM = 1536;

/* ----------------------------------------------------------------
   Cache key helpers
----------------------------------------------------------------- */

export function cacheKeyRecs(tenantId: string, query: string, filters: Record<string, unknown>): string {
  const filterStr = JSON.stringify(filters);
  return `recs:${tenantId}:${Buffer.from(query + filterStr).toString('base64url')}`;
}

export function cacheKeyProduct(productId: string): string {
  return `product:${productId}`;
}

export function cacheKeyApiKey(prefix: string): string {
  return `api:key:${prefix}`;
}

export function cacheKeyQuota(tenantId: string, date: string): string {
  return `quota:${tenantId}:${date}`;
}

export function cacheKeyRateLimit(identifier: string): string {
  return `ratelimit:${identifier}`;
}

export function cacheKeySession(sessionId: string): string {
  return `session:${sessionId}`;
}
