# Spearmint → Production-Grade Recommendation Platform
## Comprehensive Technical Report & Phased Implementation Roadmap

**Status:** Draft v1.0  
**Source app:** Spearmint — lightweight AI product recommendation app (React + Vite + Groq Llama 3.3 client-side)  
**Goal:** Upgrade into a fully professional, production-grade, enterprise-ready recommendation platform that anyone in the world can integrate into their application.

---

## Executive Summary

Spearmint currently calls the Groq API directly from the browser with a client-side API key. This is insecure, unobservable, unrate-limited, and cannot be multi-tenant. This report details the full upgrade path to a production-grade platform: a backend proxy holding the Groq key, PostgreSQL + pgvector catalog, Redis semantic cache, full observability, security hardening, reliability patterns, developer portal, testing/CI, and a 4-phase roadmap (MVP → Beta → GA → Enterprise).

---

## 1. Backend Architecture: From Client-Side to Backend Proxy

### 1.1 Why Client-Side Groq Calls Are Insecure

In Spearmint today, the Groq API key lives in the React/Vite frontend (e.g. `import.meta.env.VITE_GROQ_API_KEY` or hardcoded). Problems:

| Risk | Impact |
|------|--------|
| API key extraction | Anyone can open DevTools, view Network tab / source, and steal the key. |
| Key theft → abuse | Attacker can make unlimited Groq calls on your account, incurring cost and hitting rate limits. |
| No auth | Any anonymous caller can invoke recommendations; no per-app identity. |
| No rate limiting / quotas | A single client can exhaust your Groq budget or cause denial-of-service. |
| No observability | You cannot see who called, what they asked, latency, errors, or token cost. |
| No audit trail | No logging of prompts/responses for compliance or debugging. |
| CORS / CSP exposure | Frontend must allow `api.groq.com`, widening the attack surface. |

**Verdict:** Never embed a provider API key in client-side code. Move all Groq interaction to a backend you control.

### 1.2 Recommended Pattern: Backend Proxy

```
┌─────────────┐      HTTPS/JWT        ┌──────────────┐     HTTPS      ┌─────────┐
│   Client    │──────────────────────►│  API Proxy   │───────────────►│  Groq   │
│ (React/Vite)│   (API key in header) │ (Node/Fastify│   (server key) │  API    │
└─────────────┘                       │   holds key) │               └─────────┘
                                      └──────┬───────┘
                                             │
                             ┌───────────────┴───────────────┐
                             ▼                               ▼
                       ┌─────────────┐               ┌──────────────┐
                       │  PostgreSQL │               │    Redis     │
                       │ (catalog +  │               │ (response +  │
                       │  usage)     │               │  semantic    │
                       │             │               │  cache)      │
                       └─────────────┘               └──────────────┘
```

The proxy is the single trust boundary. It:
1. Holds the Groq API key in server env (never shipped to clients).
2. Authenticates every request (API key or JWT).
3. Validates input schema.
4. Enforces per-app rate limits & quotas.
5. Forwards to Groq with a server-side key.
6. Optionally enriches with catalog context from PostgreSQL.
7. Caches responses in Redis.
8. Returns structured, validated JSON to the client.

### 1.3 Technology Recommendations (with versions)

| Layer | Choice | Version | Rationale |
|-------|--------|---------|-----------|
| Runtime | Node.js | 22 LTS | Active LTS, excellent TypeScript support |
| API framework | Fastify | 5.x | Low overhead, built-in schema validation, async |
| Alternative framework | Express | 4.x / 5.x | Maximum ecosystem familiarity |
| Language | TypeScript | 5.x | Type safety across client + server |
| Auth | JWT (access) + API keys | — | stateless + simple service-to-service |
| Database | PostgreSQL | 16 | Mature, ACID, JSONB, pgvector |
| Vector extension | pgvector | 0.7+ | Semantic search inside Postgres |
| Cache | Redis | 7.x | Response + semantic cache |
| LLM provider | Groq | — | Llama-3.3-70b-versatile (fast) |
| Fallback model | Groq Llama-3.1-8b-instant or OpenAI GPT-4o-mini | — | cheaper fallback |

### 1.4 Reference Implementation: Fastify Proxy

```ts
// server/src/routes/recommend.ts
import Fastify from 'fastify'
import { z } from 'zod'
import { Groq } from 'groq-sdk'
import { Redis } from 'ioredis'
import { jwt } from '@fastify/jwt'
import { rateLimit } from '@fastify/rate-limit'

const app = Fastify({ logger: true })
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY! })
const redis = new Redis(process.env.REDIS_URL!)

const RecSchema = z.object({
  query: z.string().min(1).max(500),
  appId: z.string().uuid(),
  limit: z.number().int().min(1).max(50).default(10),
})

app.register(jwt, { secret: process.env.JWT_SECRET! })
app.register(rateLimit, {
  max: 100,
  timeWindow: 60_000, // per minute per appId
  keyGenerator: (req) => (req.user as any)?.appId ?? req.ip,
})

app.post<{ Body: z.infer<typeof RecSchema> }>('/v1/recommend', {
  schema: { body: RecSchema },
}, async (req, reply) => {
  const { query, appId, limit } = req.body
  const cacheKey = `rec:${appId}:${Buffer.from(query).toString('base64url')}`

  // 1. Check response cache
  const cached = await redis.get(cacheKey)
  if (cached) return JSON.parse(cached)

  // 2. Fetch catalog context (product titles/tags) for grounding
  const catalog = await fetchCatalog(appId) // PostgreSQL query

  // 3. Call Groq (backend holds key)
  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    temperature: 0.3,
    max_tokens: 500,
    messages: [
      { role: 'system', content: systemPrompt(appId) },
      { role: 'user', content: `Catalog: ${JSON.stringify(catalog)}\nUser: ${query}` },
    ],
    response_format: { type: 'json_object' },
  })

  const result = validateOutput(completion.choices[0].message.content)

  // 4. Cache (TTL 1 hour)
  await redis.setex(cacheKey, 3600, JSON.stringify(result))

  // 5. Record usage (metering)
  await recordUsage(appId, completion.usage)

  return reply.send(result)
})
```

### 1.5 Authentication & Multi-Tenancy

```
┌─────────────┐         ┌──────────────────┐         ┌─────────────┐
│ Developer   │────────►│  Developer Portal│────────►│  API Keys   │
│ (external)  │  signup │   (Next.js)      │  issue  │  (App A, B) │
└─────────────┘         └──────────────────┘         └──────┬──────┘
                                                            │
                    ┌───────────────┬───────────────┬──────┴──────┐
                    ▼               ▼               ▼
              ┌─────────┐     ┌─────────┐     ┌─────────┐
              │  App A  │     │  App B  │     │  App C  │
              │ key_A   │     │ key_B   │     │ key_C   │
              │ quota:  │     │ quota:  │     │ quota:  │
              │ 10k/mo  │     │ 100k/mo │     │ 5k/mo   │
              └────┬────┘     └────┬────┘     └────┬────┘
                   └───────────────┴───────────────┘
                                        ▼
                              ┌─────────────────┐
                              │  PostgreSQL     │
                              │  (tenants, keys,│
                              │   quotas, usage)│
                              └─────────────────┘
```

- **API keys**: issued per app in the developer portal; stored hashed (bcrypt/argon2) in PostgreSQL; passed as `Authorization: Bearer <key>` or `X-API-Key`.
- **JWT**: short-lived access tokens for the developer portal itself (OAuth2 / OIDC optional for enterprise SSO).
- **Multi-tenancy**: every request tagged with `appId`; rate limits, quotas, catalog, and cache keys namespaced by `appId`. Row-level security (RLS) in Postgres can enforce tenant isolation at the DB layer.

### 1.6 Rate Limiting & Quotas

- **Per-app rate limit**: e.g. 100 req/min, 10k req/month (tiered).
- **Token budget**: track input/output tokens per app per month; hard-stop at quota with `429 Too Many Requests` and `Retry-After`.
- **Redis sliding-window counters** keyed `rate:{appId}:{window}`.
- **Quota tiers**: Free / Pro / Enterprise with different limits and prices.

---

## 2. Product Catalog Management

### 2.1 From Static `products.js` to a Real Database

Current Spearmint pattern (static):

```js
// products.js — NOT production-grade
export const products = [
  { id: '1', name: 'Wireless Mouse', category: 'Electronics', price: 29.99 },
  // ...
]
```

Replace with PostgreSQL:

```sql
CREATE TABLE apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  api_key_hash TEXT NOT NULL,
  quota_monthly INTEGER DEFAULT 10000,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  external_id TEXT,           -- Shopify/WooCommerce product id
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  tags TEXT[],
  price_cents INTEGER,
  currency TEXT DEFAULT 'USD',
  in_stock BOOLEAN DEFAULT TRUE,
  embedding vector(1536),     -- pgvector
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ      -- soft delete
);

CREATE INDEX idx_products_app ON products(app_id);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_embedding ON products USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX idx_products_deleted ON products(deleted_at) WHERE deleted_at IS NULL;
```

### 2.2 Full-Text Search

PostgreSQL native FTS:

```sql
ALTER TABLE products ADD COLUMN search_vector tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
    setweight(to_tsvector('english', coalesce(description,'')), 'B') ||
    setweight(to_tsvector('simple', array_to_string(coalesce(tags, ARRAY[]::text[]), ' ')), 'C')
  ) STORED;

CREATE INDEX idx_products_search ON products USING gin(search_vector);

-- Query
SELECT id, title, ts_rank_cd(search_vector, query) AS rank
FROM products, plainto_tsquery('english', $1) AS query
WHERE search_vector @@ query AND app_id = $2 AND deleted_at IS NULL
ORDER BY rank DESC LIMIT 20;
```

### 2.3 Vector Embeddings (Semantic Search)

Generate embeddings via an embedding model (e.g. OpenAI `text-embedding-3-small`, 1536 dims, or a local model), store with pgvector, and query:

```ts
import { pgVector } from '@dataplan/pg' // conceptual

const embedding = await embeddings.embed(query) // 1536-dim vector

const results = await db.query(
  `SELECT id, title, description, 1 - (embedding <=> $1::vector) AS similarity
   FROM products
   WHERE app_id = $2 AND deleted_at IS NULL
   ORDER BY embedding <=> $1::vector
   LIMIT $3`,
  [embedding, appId, limit]
)
```

Hybrid search (FTS + vector, RRF) recommended for best relevance.

### 2.4 Catalog Sync / Import

| Source | Method | Notes |
|--------|--------|-------|
| CSV | `/v1/catalog/import` multipart upload, stream-parse, upsert | validate schema, dry-run mode |
| REST API | Push endpoint for clients to POST product batches | idempotent via `external_id` |
| Shopify | Webhook + Admin API polling connector | sync products/collections |
| WooCommerce | REST API consumer + webhook listener | |
| Custom | GraphQL/REST sync service | |

Versioning: every sync creates a `catalog_version`; products tagged with `version_id`; rollback supported by re-pointing active version.

```sql
CREATE TABLE catalog_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES apps(id),
  version INTEGER NOT NULL,
  status TEXT DEFAULT 'draft', -- draft, active, rolled_back
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 3. Caching Layer

### 3.1 Redis Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│ Response     │     │ Semantic     │     │ Rate-limit   │
│ cache (exact)│     │ cache (embed)│     │ counters     │
│ TTL 1h       │     │ TTL 24h      │     │ sliding win  │
└──────┬───────┘     └──────┬───────┘     └──────┬───────┘
       └────────────────────┴────────────────────┘
                            │
                      ┌──────▼──────┐
                      │   Redis 7   │
                      └─────────────┘
```

- **Response cache**: key `rec:{appId}:{hash(query)}`, TTL 1 hour. Exact-match only.
- **Semantic cache**: embed the incoming query, cosine-search Redis (via RedisVault or RedisJSON + vector index) or Postgres pgvector for semantically similar cached responses; if similarity > threshold (e.g. 0.92), return cached result without calling Groq.
- **CDN**: CloudFront / Fastly for static frontend assets; edge caching of public recommendation widgets with short TTL.

### 3.2 Cache Invalidation Strategy

| Event | Action |
|-------|--------|
| Product updated/created/deleted | Purge `rec:{appId}:*` response cache; invalidate semantic cache entries referencing changed products |
| Catalog version activated | Flush app's recommendation cache |
| TTL expiry | Natural expiry (1h response, 24h semantic) |
| Manual purge | `/v1/cache/clear` admin endpoint (API key required) |

Use Redis `SCAN` with match pattern for targeted purges, or tag-based invalidation with Redis keyspace notifications.

---

## 4. AI / LLM Production Concerns

### 4.1 Structured JSON Output

Force Groq to return JSON and validate:

```ts
const schema = z.object({
  recommendations: z.array(z.object({
    productId: z.string().uuid(),
    title: z.string(),
    reason: z.string().max(200),
    score: z.number().min(0).max(1),
  })),
})

const completion = await groq.chat.completions.create({
  model: 'llama-3.3-70b-versatile',
  response_format: { type: 'json_object' },
  messages: [...],
})

const parsed = schema.parse(JSON.parse(completion.choices[0].message.content))
```

### 4.2 System Prompt Versioning

Store system prompts in PostgreSQL with versions:

```sql
CREATE TABLE prompt_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES apps(id),
  version INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  is_active BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

Serve `prompt_versions` where `is_active = true` per app. A/B test by routing % of traffic to candidate version.

### 4.3 Few-Shot Examples

Include 2–3 example query→JSON pairs in the system prompt to steer format and tone. Keep under token budget.

### 4.4 Fallback / Degradation

```
┌─────────────────┐
│  Groq Llama-3.3 │  ← primary (fast, capable)
└────────┬────────┘
         │ fails / overloaded / 429
         ▼
┌─────────────────┐
│ Groq Llama-3.1  │  ← fallback 1 (cheaper, smaller)
│ 8B instant      │
└────────┬────────┘
         │ fails
         ▼
┌─────────────────┐
│ Static catalog  │  ← fallback 2 (rule-based: popular/in-stock)
│ fallback        │  (no LLM)
└─────────────────┘
```

Implement with a `withFallback` wrapper that catches errors and retries on the next model.

### 4.5 Cost Control

- `max_tokens` cap per call (e.g. 500).
- Token counting with `tiktoken`/`@dqbd/tiktoken` before sending; reject oversized prompts.
- Monthly token budget per app; hard-stop + 429.
- Log input/output tokens and estimated cost per call.

### 4.6 Alternative Models

Primary: Groq `llama-3.3-70b-versatile`.  
Fallbacks: Groq `llama-3.1-8b-instant`, OpenAI `gpt-4o-mini`, Anthropic `claude-3-haiku`.  
Abstract behind an `LLMProvider` interface so swapping is config-driven.

---

## 5. Observability & Monitoring

### 5.1 Structured Logging

Use Pino (Node) with JSON output, request ID correlation:

```ts
import pino from 'pino'
const log = pino({ level: 'info', transport: { target: 'pino-pretty' } })

log.info({ reqId, appId, model, tokensIn, tokensOut, latencyMs }, 'recommendation.completed')
```

### 5.2 Metrics

| Metric | Type | Source |
|--------|------|--------|
| Request latency | histogram | Fastify hook |
| Success/error rate | counter | route handler |
| Token usage (in/out) | counter | Groq `usage` |
| Estimated cost | counter | computed from tokens |
| Cache hit rate | counter | Redis |
| Active tenants | gauge | PostgreSQL |

Expose via Prometheus client (`prom-client`) at `/metrics`.

### 5.3 Distributed Tracing

OpenTelemetry SDK with OTLP exporter to Jaeger / Tempo / Honeycomb. Trace spans: `http.request`, `llm.call`, `db.query`, `cache.get`, `cache.set`.

### 5.4 Health Checks

- `/health/live` — process alive.
- `/health/ready` — DB, Redis, Groq reachable.

### 5.5 Alerting

Alert on: error rate > 5%, p95 latency > 2s, Groq 429s spike, cache hit rate < 40%, token budget near limit.

### 5.6 Developer Telemetry Dashboard

Production-grade equivalent of Spearmint's dev console: Next.js dashboard showing per-app usage, latency, error rates, top queries, cost, and cache hit rate. Built on the same metrics/traces.

```
┌─────────────────────────────────────────────────────────┐
│  Spearmint Platform — Developer Telemetry Console       │
├─────────────┬─────────────┬─────────────┬───────────────┤
│  Requests   │  Errors %   │  p95 Latency│  Cost / mo   │
│  124,502    │  0.8%       │  412ms      │  $342.10    │
├─────────────┴─────────────┴─────────────┴───────────────┤
│  Per-app usage | Top queries | Cache hit | Recent traces │
└─────────────────────────────────────────────────────────┘
```

---

## 6. Security

### 6.1 CORS

Restrict to registered origins per app (stored in PostgreSQL), not `*`:

```ts
app.register(cors, {
  origin: (origin, cb) => {
    const allowed = await isAllowedOrigin(origin) // DB lookup
    cb(null, allowed)
  },
  credentials: true,
})
```

### 6.2 Input Validation & Sanitization

- Zod schemas on every endpoint.
- Sanitize user query text before embedding into prompts (prevent prompt injection: strip system-prompt override attempts).
- Limit query length.

### 6.3 CSRF Protection

For cookie-based auth (developer portal): SameSite=Strict cookies + CSRF tokens. For API-key auth (recommendation API), CSRF not applicable (bearer tokens aren't sent automatically by browsers).

### 6.4 Content Security Policy

```
Content-Security-Policy: default-src 'self'; connect-src 'self' https://api.yourplatform.com; img-src 'self' https://cdn.yourplatform.com; script-src 'self';
```

### 6.5 Secret Management

- Development: `.env` (never committed).
- Production: environment variables injected by platform (Railway/Render/AWS), or Vault (HashiCorp / AWS Secrets Manager / GCP Secret Manager).
- Rotate Groq keys periodically.

### 6.6 GDPR / Data Privacy

- Minimize PII: don't send user personal data to Groq unless necessary; pseudonymize.
- Right to erasure: `DELETE /v1/admin/apps/:appId/data` purges user data + logs.
- Data residency: deploy in EU region for EU customers.
- Record of processing: log what data goes to the LLM provider.
- Cookie consent for developer portal.

---

## 7. Reliability

### 7.1 Retries with Exponential Backoff

```ts
import pRetry from 'p-retry'

const result = await pRetry(() => groq.chat.completions.create({...}), {
  retries: 3,
  minTimeout: 1000,
  maxTimeout: 8000,
  factor: 2,
})
```

### 7.2 Circuit Breaker

Use `opossum` or `awesome-breaker`: after N failures, open circuit and return fallback immediately for M seconds.

### 7.3 Timeouts

- Groq call: 10s hard timeout.
- DB query: 5s.
- Overall request: 15s.

### 7.4 Graceful Degradation

If all LLM providers fail → return static/popular-product recommendations with `degraded: true` flag in response.

### 7.5 Load Balancing & Auto-Scaling

- Run Fastify behind NGINX / AWS ALB / K8s Service.
- Autoscale on CPU/memory or custom metric (request queue length).
- Redis + PostgreSQL managed (RDS / ElastiCache) with read replicas for catalog reads.

### 7.6 Deployment Strategy

- **Rolling update** (default): K8s Deployment `strategy: RollingUpdate`, maxSurge 1, maxUnavailable 0.
- **Blue/green**: for breaking API changes, route traffic via service mesh or ingress weight.
- **Canary**: 5% → 25% → 50% → 100%.

---

## 8. Developer Experience (DX)

### 8.1 Components

| Component | Purpose |
|-----------|---------|
| Developer portal | Signup, create apps, view keys, usage, billing |
| API reference | OpenAPI/Swagger docs for `/v1/*` |
| Quickstart guides | cURL, Node, React, Python snippets |
| SDKs | Official TypeScript + community SDKs |
| Error codes | Standardized (`ERR_AUTH_INVALID`, `ERR_RATE_LIMITED`, `ERR_QUOTA_EXCEEDED`, `ERR_PROVIDER_DOWN`) |
| Status page | StatusHub / custom page showing uptime & incidents |
| Billing/usage metering | Per-app token & request counters → Stripe invoicing |

### 8.2 Example Quickstart (cURL)

```bash
curl -X POST https://api.spearmint.io/v1/recommend \
  -H "Authorization: Bearer sk_live_..." \
  -H "Content-Type: application/json" \
  -d '{"query":"wireless headphones under $100","limit":5}'
```

Response:
```json
{
  "recommendations": [
    {"productId":"uuid","title":"Sony WH-1000XM5","reason":"Noise-cancelling, under $100","score":0.94}
  ],
  "cached": false,
  "model": "llama-3.3-70b-versatile"
}
```

### 8.3 Example SDK (TypeScript)

```ts
import { Spearmint } from '@spearmint/sdk'

const client = new Spearmint({ apiKey: 'sk_live_...' })
const result = await client.recommend('wireless headphones under $100', { limit: 5 })
```

---

## 9. Testing & CI/CD

### 9.1 Test Pyramid

```
        /\
       /E2E\   (Playwright) — critical user journeys
      /======\
     /  INT   \  (Vitest + supertest) — API contracts
    /==========\
   /   UNIT    \  (Vitest) — pure functions, validators
  /==============\
```

- **Unit**: Zod schemas, prompt builders, cost calculators, cache key hashing.
- **Integration**: Fastify routes against test PostgreSQL (Testcontainers) + Redis.
- **E2E**: Playwright against developer portal + recommendation flow.

### 9.2 Linting / Type-Checking

- ESLint + `@typescript-eslint`
- Prettier
- `tsc --noEmit` in CI

### 9.3 GitHub Actions Pipeline

```yaml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres: image: postgres:16
      redis: image: redis:7
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '22' }
      - run: pnpm install
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test:unit
      - run: pnpm test:integration
      - run: pnpm test:e2e
  release:
    needs: test
    if: github.ref == 'refs/heads/main'
    run: semantic-release + docker build/push
```

### 9.4 Semantic Versioning & Changelog

- `semantic-release` with conventional commits.
- `CHANGELOG.md` auto-generated.

---

## 10. Phased Roadmap

```
MVP          BETA             GA             ENTERPRISE
─────        ────             ──             ─────────
Weeks 1-4    Weeks 5-8        Weeks 9-12     Month 5+
```

| Phase | Focus | Key Deliverables |
|-------|-------|------------------|
| **MVP** | Secure proxy + core recommend | Fastify proxy, Groq key server-side, JWT/API-key auth, rate limit, PostgreSQL catalog, Redis response cache, structured JSON + Zod, `/health`, basic logging |
| **Beta** | Catalog + observability | Full-text + vector search, CSV/API import, semantic cache, Prometheus metrics, OpenTelemetry tracing, dev telemetry dashboard, error codes, docs |
| **GA** | Reliability + DX | Circuit breakers, retries, timeouts, graceful degradation, auto-scaling, blue/green deploys, SDKs (TS), quickstart guides, status page, billing metering (Stripe), GDPR erasure endpoint |
| **Enterprise** | Multi-tenant scale | SSO/OIDC, RBAC, audit logs, SLA, dedicated instances, data residency, advanced catalog connectors (Shopify/WooCommerce), prompt versioning/A/B, enterprise support |

### Priority Ordering (within MVP)

1. Backend proxy with Groq key server-side (security — unblock everything)
2. API-key auth + per-app rate limiting (multi-tenancy foundation)
3. PostgreSQL catalog replacing products.js
4. Redis response cache (cost & latency)
5. Structured output + Zod validation (correctness)
6. Health checks + structured logging (observability baseline)
7. CI/CD pipeline + tests (quality)

---

## Appendix A: Implementation Checklist

```
[ ] Backend proxy (Fastify) holding GROQ_API_KEY server-side
[ ] Auth: API keys (hashed in Postgres) + JWT for portal
[ ] Per-app rate limiting (Redis sliding window)
[ ] Quotas: monthly requests + tokens per app
[ ] PostgreSQL: apps, products, catalog_versions tables
[ ] pgvector extension + embeddings column
[ ] Full-text search (tsvector + GIN)
[ ] Catalog import: CSV + REST push endpoint
[ ] Redis: response cache (TTL 1h) + semantic cache
[ ] Cache invalidation on catalog change
[ ] Groq structured JSON output + response_format
[ ] System prompt versions table + active prompt per app
[ ] Few-shot examples in system prompt
[ ] Fallback chain: Llama-3.3 → Llama-3.1 → static catalog
[ ] Cost control: max_tokens, token counting, monthly budget
[ ] Structured logging (Pino) + request IDs
[ ] Prometheus metrics endpoint
[ ] OpenTelemetry tracing (Jaeger/Tempo)
[ ] /health/live + /health/ready
[ ] Alerting rules (error rate, latency, quota, 429s)
[ ] CORS with registered origins
[ ] Input validation (Zod) + sanitization
[ ] CSRF + CSP for portal
[ ] Secret management (env / Vault)
[ ] GDPR: data erasure endpoint, pseudonymization
[ ] Retries with exponential backoff (p-retry)
[ ] Circuit breaker (opossum)
[ ] Timeouts on Groq/DB calls
[ ] Graceful degradation to static recommendations
[ ] Load balancer + autoscaling config
[ ] Blue/green + rolling deployment
[ ] Developer portal (Next.js) + API keys UI
[ ] OpenAPI docs + quickstart guides
[ ] TypeScript SDK (@spearmint/sdk)
[ ] Error code registry
[ ] Status page
[ ] Stripe billing metering
[ ] Unit tests (Vitest)
[ ] Integration tests (Testcontainers DB/Redis)
[ ] E2E tests (Playwright)
[ ] ESLint + Prettier + tsc --noEmit
[ ] GitHub Actions CI pipeline
[ ] Semantic release + CHANGELOG
[ ] Architecture diagrams (this report)
[ ] Runbook / incident response doc
```

---

## Appendix B: Minimal Viile Architecture Diagram (Final Target)

```
                          ┌─────────────────────────────────────────┐
                          │           EXTERNAL CLIENTS              │
                          │  (React, mobile, 3rd-party servers)     │
                          └──────────────┬──────────────────────────┘
                                         │ HTTPS / JWT or API key
                                         ▼
                    ┌──────────────────────────────────────────────────┐
                    │              API GATEWAY / LB                    │
                    │  (NGINX / AWS ALB / K8s Ingress — TLS, CORS)     │
                    └──────────────┬───────────────────────────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                    ▼
    ┌──────────────┐      ┌──────────────┐      ┌──────────────┐
    │  Fastify     │      │  Fastify     │      │  Fastify     │
    │  pod #1      │      │  pod #2      │      │  pod #N      │
    │ (recommend)  │      │ (recommend)  │      │ (recommend)  │
    └──────┬───────┘      └──────┬───────┘      └──────┬───────┘
           │                    │                    │
           └────────────────────┴────────────────────┘
                                  │
              ┌───────────────────┼───────────────────┐
              ▼                   ▼                   ▼
    ┌──────────────┐    ┌──────────────┐    ┌──────────────┐
    │  PostgreSQL  │    │    Redis     │    │   Groq API   │
    │ (catalog +   │    │ (cache +     │    │  (server     │
    │  usage/keys) │    │  rate limit) │    │   side key)  │
    └──────────────┘    └──────────────┘    └──────────────┘
```

---

**End of report.** The next step is to prioritize the MVP checklist and scaffold the Fastify proxy repository.