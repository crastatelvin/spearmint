# Part 3 — Production-Grade AI Product Recommendation Platform
## Multi-Provider LLM Platform: Detailed Design & Implementation Plan

**Source research:** LLM_PROVIDER_RESEARCH_REPORT.md, AI_PRODUCT_RECOMMENDATION_STACK_REPORT.md, AI_PRODUCT_RECOMMENDATION_PROVIDER_TECHNICAL_REPORT.md

---

## 0. Executive Summary

Build a production-grade, multi-provider AI product recommendation platform (Spearmint upgraded). The architecture centers on a **provider-agnostic LLM gateway** that routes requests across Groq (primary), OpenAI (fallback 1), Together AI (fallback 2) with automatic failover, circuit breakers, structured JSON output enforcement, cost gating, and per-tenant rate limiting/quotas. A **Fastify recommendation API service** wraps the gateway, exposing REST endpoints for product recommendation generation, catalog management, and embedding generation. Data layer: **PostgreSQL 16 + pgvector** (multi-tenant catalog + embeddings) with **Redis** (caching, rate-limit counters, sessions). Full observability, auth (Clerk + argon2 API keys), Stripe metered billing, Docker, Terraform, CI/CD.

**Key providers (decision locked):**
| Layer | Provider | Role |
|-------|----------|------|
| LLM primary | Groq | llama-3.3-70b-versatile / llama-3.1-8b-instant (OpenAI-compatible) |
| LLM fallback 1 | OpenAI | gpt-4o / gpt-4o-mini |
| LLM fallback 2 | Together AI | Open-weight serverless models |
| Embeddings | OpenAI | text-embedding-3-small (1536 dims) |
| Catalog + vector DB | PostgreSQL 16 + pgvector | Multi-tenant product catalog, RLS isolation |
| Cache / rate limit / sessions | Redis | Upstash / ElastiCache |
| Auth (customer) | Clerk | Hosted OIDC, JWT |
| Auth (API keys, M2M) | Self-implemented | argon2id-hashed keys in DB |
| Billing | Stripe | Subscriptions + metered usage |
| Infra | AWS | ECS Fargate, RDS, ElastiCache, API Gateway, Secrets Manager, CloudFront |
| Observability | Datadog + Pino + Sentry + UptimeRobot | APM, structured logs, error tracking, uptime |
| IaC | Terraform | AWS provider |
| CI/CD | GitHub Actions | Tests, build, ECS deploy |

---

## 1. Provider Decision Matrix (locked from research)

### LLM providers

| Provider | Models | JSON mode | Rate-limit signal | Cost/1M (in/out) | Notes |
|----------|--------|-----------|-------------------|------------------|-------|
| Groq | llama-3.3-70b-versatile, llama-3.1-8b-instant, gpt-oss-* | json_schema (strict on select models), json_object best-effort | x-ratelimit-*, retry-after | ContactSales (dev) | Primary; LPU ~280-560 tps; OpenAI-compatible baseURL |
| OpenAI | gpt-4o, gpt-4o-mini, text-embedding-3-small/large | json_schema strict, json_object | ratelimit-*, retry-after | 4o: $2.50/$10; 4o-mini: $0.15/$0.60; emb-3-small: $0.02 | Fallback 1; strict structured outputs |
| Together | 100+ open-weight | json_object best-effort | 429/503 | per catalog | Fallback 2; auto prompt caching |

**Failover chain:** Groq → OpenAI → Together AI. Fatal errors (400/401/403) do NOT failover unless another provider can handle. Transient (429/503/>=500/network) retry with backoff then failover.

### Non-LLM providers
- Catalog DB: PostgreSQL 16 + pgvector (Neon / AWS RDS Multi-AZ)
- Cache: Redis (Upstash / ElastiCache)
- Auth: Clerk (OIDC) + self argon2 API keys
- Billing: Stripe
- Infra: AWS (ECS Fargate, RDS, ElastiCache, API Gateway, Secrets Manager, CloudFront, Route53)
- Observability: Pino (logs), Datadog (APM/traces), Sentry (errors), UptimeRobot (uptime)

---

## 2. Target Architecture (ASCII)

```
┌──────────────────────────────────────────────────────────────────────┐
│                         EXTERNAL CLIENTS                             │
│  (web app, mobile, partner integrations via your embeddable SDK)     │
└──────────────────────────────────────────────────────────────────────┘
                                   │
                                   │ HTTPS / JWT or API-Key
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    API GATEWAY (AWS API Gateway HTTP API)             │
│  - throttling / usage plans                                          │
│  - Lambda authorizer: verify Clerk JWT or argon2 API key             │
│  - CORS, WAF, custom domain                                          │
└──────────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│              ECS FARGATE — Fastify Recommendation API (stateless)   │
│  ┌─────────────┐  ┌──────────────────┐  ┌──────────────────────┐    │
│  │ Routes      │  │ Auth Middleware  │  │ LLM Gateway Client   │    │
│  │ (recommend) │  │ (Clerk + API key)│  │ (failover + breaker) │    │
│  │ (catalog)   │  │ + rate limit     │  │ + cost gate          │    │
│  │ (embeddings)│  │ + tenant ctx     │  │ + structured output  │    │
│  └─────────────┘  └──────────────────┘  └──────────────────────┘    │
└──────────────────────────────────────────────────────────────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                    ▼
┌──────────────┐      ┌──────────────────┐   ┌──────────────────┐
│ PostgreSQL   │      │ Redis            │   │ Groq / OpenAI    │
│ 16 + pgvector│      │ (cache, rate     │   │ / Together APIs  │
│ (catalog,    │      │  limit counters, │   │ (server-side keys│
│  users, keys,│      │  sessions,       │   │  via Secrets Mgr)│
│  quotas, RLS)│      │  semantic cache) │   └──────────────────┘
└──────────────┘      └──────────────────┘
              │
              ▼
      ┌──────────────────┐
      │ AWS Secrets Mgr  │  (Groq key, OpenAI key, Stripe key, DB creds)
      └──────────────────┘
```

---

## 3. Monorepo Layout (pnpm workspaces)

```
spearmint-platform/
├── package.json              # root workspace config
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── packages/
│   ├── shared/               # shared types, Zod schemas, constants
│   │   ├── src/types.ts
│   │   ├── src/schemas.ts    # Zod validation schemas
│   │   └── src/constants.ts
│   └── llm-gateway/          # multi-provider LLM abstraction + failover
│       ├── package.json
│       ├── tsconfig.json
│       ├── src/index.ts
│       ├── src/types.ts      # LLMProvider interface, LLMRequest/Response, errors
│       ├── src/factory.ts    # provider constructors
│       ├── src/gateway.ts    # LLMGateway: routing, circuit breaker, failover
│       ├── src/providers/
│       │   ├── base.ts       # abstract base provider
│       │   ├── groq.ts
│       │   ├── openai.ts
│       │   └── together.ts
│       ├── src/cost.ts       # estimateCost, token counting
│       └── src/health.ts     # provider health checks
├── services/
│   └── recommendation-api/   # Fastify service
│       ├── package.json
│       ├── tsconfig.json
│       ├── src/index.ts      # app entry
│       ├── src/routes/
│       │   ├── recommend.ts  # POST /v1/recommend
│       │   ├── catalog.ts    # catalog CRUD
│       │   ├── embeddings.ts # POST /v1/embeddings
│       │   └── health.ts     # GET /health
│       ├── src/plugins/
│       │   ├── db.ts         # pg pool + tenant context
│       │   ├── redis.ts      # ioredis client
│       │   ├── auth.ts       # Clerk JWT + API key auth
│       │   ├── rateLimit.ts  # Redis token bucket (Lua)
│       │   ├── logger.ts     # Pino
│       │   └── sentry.ts     # Sentry
│       ├── src/services/
│       │   ├── recommendService.ts
│       │   ├── catalogService.ts
│       │   └── embeddingService.ts
│       ├── src/middleware/
│       │   ├── tenantContext.ts
│       │   └── errorHandler.ts
│       └── src/scripts/
│           └── seed.ts       # seed catalog + embeddings
├── infra/
│   └── terraform/            # AWS: VPC, ECS, RDS, ElastiCache, API GW, Secrets Mgr
├── docker/
│   └── Dockerfile            # multi-stage build for recommendation-api
├── .github/workflows/
│   └── ci-cd.yml             # test, build, deploy
├── README.md
└── .env.example
```

---

## 4. Detailed Component Designs

### 4.1 LLM Gateway (`packages/llm-gateway`)

**`LLMProvider` interface** (from research §3):
- `name`, `isAvailable()`, `health()`, `chat(request)`, `stream(request)`, `countTokens(text, model?)`, `estimateCost(inputTokens, outputTokens, model)`

**Providers:**
- `GroqProvider`: OpenAI SDK pointed at `https://api.groq.com/openai/v1`; models `llama-3.3-70b-versatile` (quality) / `llama-3.1-8b-instant` (cost/speed); `response_format: {type: 'json_object'}` best-effort (strict only on select models); validate + retry on mismatch.
- `OpenAIProvider`: official `openai` SDK; `response_format: {type: json_schema, strict: true}` on gpt-4o/gpt-4o-mini; embeddings via `embeddings.create`.
- `TogetherProvider`: OpenAI-compatible baseURL `https://api.together.ai/v1`; `response_format: {type: json_object}` best-effort.

**`LLMGateway`:**
- `chat(request)`: select provider order (request override → health/cost-sorted), try each, circuit-breaker gating, record success/failure, normalize errors (rateLimit/transient/fatal), return first success or throw last error.
- Circuit breaker per provider: threshold 5 failures → cooldown 60s → half-open probe 2 requests.
- `healthCheckAll()`: returns ProviderHealth[].
- Cost gating: `estimateCost()` pre-flight; reject if > per-request budget from tenant config.

### 4.2 Recommendation API (`services/recommendation-api`)

**Routes:**
- `POST /v1/recommend` — body: `{ query, tenantId?, category?, maxPrice?, limit? }` → calls LLM gateway + catalog lookup → returns structured recommendations.
- `GET /v1/catalog` / `POST /v1/catalog` / `PUT /v1/catalog/:id` / `DELETE /v1/catalog/:id` — product CRUD (tenant-scoped via RLS).
- `POST /v1/embeddings` — generate/store embeddings for products (async job-ready).
- `GET /health` — liveness + readiness + provider health.

**Plugins:** db (pg pool + `app.current_tenant_id`), redis, auth (Clerk verify + API key argon2), rateLimit (token bucket Lua), logger (Pino), sentry.

**Middleware:** tenant context (set `app.current_tenant_id` from X-Tenant-Id or API key), error handler (standardized JSON error codes).

### 4.3 Database schema (`PostgreSQL 16 + pgvector`)

From stack report §3 (DDL). Core tables: `tenants`, `categories`, `products` (with `embedding vector(1536)`), `product_variants`, `users`, `api_keys`, `usage_events`. RLS policies enforce `tenant_id = current_setting('app.current_tenant_id')`. Indexes: HNSW on `embedding vector_cosine_ops`, GIN on `tags`/`attributes`, GIN on full-text tsvector, B-tree on tenant+active.

### 4.4 Caching (`Redis`)

| Key pattern | TTL | Invalidation |
|-------------|-----|--------------|
| `api:key:{prefix}` | 300s | immediate delete on rotation |
| `quota:{tenantId}:{date}` | 86400s | increment + refresh TTL |
| `product:{id}` | 3600s | immediate delete on update |
| `recs:{tenantId}:{queryHash}` | 900s | on catalog/embedding change |
| `session:{id}` | 1800s | on logout |

Strategies: cache-aside with explicit invalidation (default), write-through TTL backstop, pub/sub for distributed invalidation.

### 4.5 Rate limiting

Redis token bucket (Lua script, atomic). Per identity (userId or API key), per endpoint tier. Capacity + refill rate from tenant plan. Returns 429 + `Retry-After` when exhausted.

### 4.6 Auth

- Customer-facing: Clerk OIDC, verify JWT in Fastify `onRequest` hook, attach `clerkUser`.
- M2M / partner API keys: argon2id hash in `api_keys` table, lookup by `key_prefix` (first 8 chars), verify full key, increment quota, enforce daily quota.

### 4.7 Observability

- Pino structured JSON logger with secret redaction (`password`, `apiKey`, `secret`, `authorization`, `stripeKey`).
- Sentry error tracking with `beforeSend` PII scrub, release tracking, source maps.
- Datadog APM + logs + traces (OpenTelemetry).
- Health endpoints: `/health/live`, `/health/ready` (DB ping, Redis ping, provider health).

### 4.8 Security

- TLS 1.2+, CORS allowlist (not `*`), CSP, Zod input validation on all bodies, request size limits, API keys hashed never returned plaintext, secrets in AWS Secrets Manager, RLS enforced at DB level, audit log of access.

---

## 5. API Specification

### POST /v1/recommend
```
Request:
  Content-Type: application/json
  Authorization: Bearer <clerk-jwt>  OR  X-API-Key: <api-key>
  Body: {
    query: string (required, 1-500 chars),
    tenantId?: string (uuid),
    categoryId?: string (uuid),
    maxPriceCents?: int,
    limit?: int (1-50, default 10),
    provider?: 'groq'|'openai'|'together' (override)
  }
Response 200:
  {
    recommendations: [{ id, sku, name, description, price_cents, currency, reason, score }],
    model: string,
    provider: string,
    latencyMs: int,
    cached: boolean,
    usage: { inputTokens, outputTokens, costCents }
  }
Response 429: { error: 'rate_limit_exceeded', retryAfter: int }
```

### Catalog CRUD, embeddings, health — standard REST.

---

## 6. Implementation Phases

**Phase 1 (Core):** monorepo scaffold, shared types/schemas, llm-gateway (Groq + OpenAI + Together + factory + gateway + circuit breaker), Fastify service skeleton, health endpoint.
**Phase 2 (Data + cache):** PostgreSQL + pgvector schema/migrations, Redis client, rate limiter, tenant context RLS.
**Phase 3 (Auth + billing):** Clerk JWT middleware, argon2 API keys, Stripe metered billing stubs, quota enforcement.
**Phase 4 (Recommendations + embeddings):** recommend route (LLM → catalog → structured output), embedding generation route, semantic cache.
**Phase 5 (Observability + ops):** Pino, Sentry, Datadog, health checks, Docker, Terraform, CI/CD.
**Phase 6 (Testing + docs):** unit + integration tests (Testcontainers), README, onboarding guide.

---

## 7. Open Questions / Verification Before Production Commit
- Groq llama-3.3-70b / llama-3.1-8b production pricing is "ContactSales" — confirm via Groq console.
- Anthropic / Gemini / Mistral / Cohere pricing pages were blocked — verify before adding as providers.
- Groq strict Structured Outputs on llama-3.3-70b: confirm support (currently best-effort JSON Object Mode).
- Stripe webhook secret and price IDs must be configured per environment.