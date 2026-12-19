# Spearmint Recommendation API

Production-grade AI product recommendation platform with multi-provider LLM support.

<div align="center">

<!-- Tech Stack Badges -->
![Node.js](https://img.shields.io/badge/Node.js-26-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=for-the-badge&logo=fastify&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Kiri](https://img.shields.io/badge/Kiri-Docker_compatible-5B5B5B?style=for-the-badge)
![Pino](https://img.shields.io/badge/Pino-Logging-5B5B5B?style=for-the-badge)
![Sentry](https://img.shields.io/badge/Sentry-Error_Tracking-222222?style=for-the-badge&logo=sentry&logoColor=white)
![Clerk](https://img.shields.io/badge/Auth-Clerk-6427FF?style=for-the-badge&logo=clerk&logoColor=white)
![Stripe](https://img.shields.io/badge/Billing-Stripe-626CD6?style=for-the-badge&logo=stripe&logoColor=white)
![Terraform](https://img.shields.io/badge/IaC-Terraform-623CE4?style=for-the-badge&logo=terraform&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

<br/>
<br/>

**Live at:** `http://127.0.0.1:3000`  •  **Deployed via:** Kiri (Docker-compatible container engine)

</div>

## Architecture

- **Runtime**: Node.js 26 + Fastify 5 + TypeScript 5.8
- **LLM Gateway**: Groq (primary) → OpenAI (fallback) → Together AI (fallback)
- **Database**: PostgreSQL 16 + pgvector (Neon/AWS Aurora)
- **Cache/Rate Limit**: Redis 7 (Upstash/ElastiCache)
- **Auth**: Clerk (customer OIDC) + argon2-hashed API keys (M2M)
- **Observability**: Pino + Sentry + Datadog
- **Billing**: Stripe metered usage
- **Infrastructure**: AWS ECS Fargate + Terraform + GitHub Actions

## Verification — Service Running

The service is containerized and running on port 3000 via Kiri.

### Container status

![Container Running](screenshot-container.png)

### Liveness probe — `GET /health/live`

![Liveness Probe](screenshot-health-live.png)

### Readiness probe — `GET /health/ready`

DB/Redis are not running in this environment; the service responds 200 with fail-open status (down dependencies reported gracefully).

![Readiness Probe](screenshot-health-ready.png)

## Quick Start

### Prerequisites

- Node.js 26+
- PostgreSQL 16 with pgvector extension
- Redis 7
- Groq API key (primary LLM)
- OpenAI API key (fallback + embeddings)
- Clerk account (auth)
- Stripe account (billing, optional)

### Local Development

```bash
# From repo root
npm install

# Copy and configure environment
cp services/recommendation-api/.env.example services/recommendation-api/.env
# Edit .env with your keys

# Start dependencies
docker-compose -f services/recommendation-api/docker-compose.yml up -d

# Run migrations
npm run db:migrate --workspace=@spearmint/recommendation-api

# Seed demo data
npm run db:seed --workspace=@spearmint/recommendation-api

# Start dev server
npm run dev --workspace=@spearmint/recommendation-api
```

### Docker (Kiri-compatible)

```bash
# Build
docker build -t recommendation-api -f services/recommendation-api/Dockerfile .

# Run
docker run -p 3000:3000 --env-file .env recommendation-api

# Verify
curl http://localhost:3000/health/live
```

### AWS (Terraform)

```bash
cd terraform
terraform init
terraform plan -var="environment=production" -var="domain_name=api.example.com" ...
terraform apply
```

**CI/CD**: GitHub Actions workflow at `.github/workflows/ci.yml` handles lint, typecheck, test, build, and deploy on push to main/develop.

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health/live` | None | Liveness probe |
| GET | `/health/ready` | None | Readiness probe (DB + Redis) |
| POST | `/v1/recommend` | Required | Get AI recommendations |
| GET | `/v1/catalog/tenants` | Required | List tenants |
| POST | `/v1/catalog/tenants` | Required | Create tenant |
| GET | `/v1/catalog/products` | Required | List products |
| POST | `/v1/catalog/products` | Required | Create product |
| GET | `/v1/catalog/products/:id` | Required | Get product |
| PUT | `/v1/catalog/products/:id` | Required | Update product |
| DELETE | `/v1/catalog/products/:id` | Required | Delete product |
| POST | `/v1/catalog/categories` | Required | Create category |
| POST | `/v1/catalog/api-keys` | Required | Create API key |
| GET | `/v1/catalog/api-keys` | Required | List API keys |
| POST | `/v1/embeddings/generate` | Required | Generate product embedding |
| POST | `/v1/embeddings/generate-batch` | Required | Batch generate embeddings |

## Authentication

**Customer (Clerk)**:
```
Authorization: Bearer <clerk_session_token>
```

**Partner / M2M (API Key)**:
```
X-API-Key: sk_live_<key>
```

Both require `X-Tenant-Id` header for tenant-scoped access.

## Recommendation Request

```bash
curl -X POST http://localhost:3000/v1/recommend \
  -H "Content-Type: application/json" \
  -H "X-API-Key: sk_live_..." \
  -H "X-Tenant-Id: <tenant_id>" \
  -d '{
    "query": "wireless headphones for travel under $200",
    "limit": 5,
    "maxPriceCents": 20000,
    "provider": "groq"
  }'
```

Response:
```json
{
  "recommendations": [
    {
      "id": "prod-1",
      "tenant_id": "tenant-1",
      "category_id": "cat-1",
      "sku": "SKU-001",
      "name": "Wireless Headphones",
      "price_cents": 19999,
      "currency": "USD",
      "reason": "Excellent noise cancellation for travel, 30-hour battery",
      "score": 0.95
    }
  ],
  "model": "llama-3.3-70b-versatile",
  "provider": "groq",
  "latencyMs": 423,
  "cached": false,
  "usage": { "inputTokens": 1234, "outputTokens": 156, "costCents": 2 }
}
```

## Environment Variables

See `.env.example` for all options.

| Variable | Required | Description |
|----------|----------|-------------|
| `GROQ_API_KEY` | Yes | Groq API key (primary LLM) |
| `OPENAI_API_KEY` | Yes | OpenAI API key (fallback + embeddings) |
| `TOGETHER_API_KEY` | No | Together AI key (3rd fallback) |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Redis connection string |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key for JWT verification |
| `STRIPE_SECRET_KEY` | No | Stripe secret key for billing |
| `SENTRY_DSN` | No | Sentry DSN for error tracking |

## Testing

```bash
# All tests
npm test --workspace=@spearmint/recommendation-api

# Specific package tests
npm test --workspace=@spearmint/shared
npm test --workspace=@spearmint/llm-gateway
```

## Project Structure

```
services/recommendation-api/
├── src/
│   ├── index.ts                 # App entry point
│   ├── config.ts                # Environment config
│   ├── plugins/
│   │   ├── logger.ts            # Pino logger
│   │   ├── sentry.ts            # Sentry init
│   │   ├── db.ts                # PostgreSQL pool
│   │   ├── redis.ts             # Redis client
│   │   ├── auth.ts              # Clerk + API key auth
│   │   └── rateLimit.ts         # Redis token bucket
│   ├── middleware/
│   │   ├── errorHandler.ts      # Standardized errors
│   │   └── tenantContext.ts     # Tenant header
│   ├── routes/
│   │   ├── recommend.ts         # POST /v1/recommend
│   │   ├── catalog.ts           # CRUD endpoints
│   │   ├── embeddings.ts        # Embedding generation
│   │   └── health.ts            # Health checks
│   ├── services/
│   │   ├── recommendService.ts  # Core recommendation logic
│   │   ├── catalogService.ts    # Catalog CRUD
│   │   ├── embeddingService.ts  # OpenAI embeddings
│   │   └── healthService.ts     # Health checks
│   ├── scripts/
│   │   ├── migrate.ts           # Migration runner
│   │   └── seed.ts              # Demo data seeder
│   └── migrations/
│       └── 001_initial_schema.sql
├── Dockerfile
├── docker-compose.yml
├── package.json
├── tsconfig.json
└── .env.example
```

## Multi-Provider LLM Failover

The LLM Gateway (`@spearmint/llm-gateway`) implements:

1. **Primary**: Groq (llama-3.3-70b-versatile) - fastest, lowest latency
2. **Fallback 1**: OpenAI (gpt-4o-mini) - strict structured outputs, higher quality
3. **Fallback 2**: Together AI (meta-llama-3.1-8b) - open-source models

Failover triggers: network errors, 429/5xx, circuit breaker open (5 failures → 60s cooldown → half-open probe).

## Database Schema

Key tables:
- `tenants` - Multi-tenant organizations
- `categories` - Product categories (per-tenant)
- `products` - Products with pgvector(1536) embeddings
- `api_keys` - Argon2-hashed M2M credentials
- `users` - Clerk-linked customer users
- `usage_events` - Metered billing events

RLS policies enforce tenant isolation via `app.current_tenant_id` session variable.

## Rate Limiting

- Token bucket algorithm (Redis Lua script)
- Per-API-key or per-IP
- Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`
- 429 with JSON error body on limit exceeded

## Cost Estimation

Rough per-request costs (approximate):
- Groq llama-3.3-70b: ~$0.50/1M in, $1.00/1M out (dev, contact sales for prod)
- OpenAI gpt-4o-mini: $0.15/1M in, $0.60/1M out
- OpenAI text-embedding-3-small: $0.02/1M

Usage recorded in `usage_events` for Stripe metered billing.

## License

MIT
