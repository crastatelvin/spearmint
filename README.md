# Spearmint Platform — Production-Grade AI Product Recommendation

A production-grade, multi-provider AI product recommendation platform. Upgrades the
[Spearmint](https://github.com/crastatelvin/spearmint) demo into an enterprise service:

- **Multi-provider LLM gateway**: Groq (primary) → OpenAI (fallback 1) → Together AI (fallback 2)
  with circuit breakers, automatic failover, structured JSON output, and cost gating.
- **Fastify recommendation API** with catalog CRUD, embedding generation, and hybrid search.
- **PostgreSQL 16 + pgvector** multi-tenant product catalog with row-level security.
- **Redis** response cache, semantic cache, token-bucket rate limiting, sessions.
- **Auth**: Clerk (customer OIDC) + argon2id-hashed API keys (partner/M2M).
- **Billing**: Stripe subscriptions + metered usage.
- **Observability**: Pino structured logs, Datadog APM/traces, Sentry errors, UptimeRobot.
- **Infra**: AWS ECS Fargate, RDS Multi-AZ, ElastiCache, API Gateway, Secrets Manager; Terraform IaC.
- **CI/CD**: GitHub Actions, blue/green + canary deploys, Vitest + Playwright.

## Repository layout

```
packages/
  shared/          # shared types, Zod schemas, constants
  llm-gateway/     # multi-provider LLM abstraction + failover + circuit breaker
services/
  recommendation-api/  # Fastify service (routes, auth, cache, rate limit)
infra/
  terraform/       # AWS infrastructure as code
docker/
  Dockerfile
.github/workflows/ ci-cd.yml
```

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Copy env and fill in secrets
cp .env.example .env
# edit .env with your keys

# 3. Start Postgres + Redis (docker-compose) or point DATABASE_URL/REDIS_URL at managed services

# 4. Run migrations + seed
npm run db:migrate
npm run db:seed

# 5. Typecheck + build
npm run typecheck
npm run build

# 6. Start dev server
npm run dev
```

## Providers (locked)

| Layer | Provider |
|-------|----------|
| LLM primary | Groq (llama-3.3-70b-versatile / llama-3.1-8b-instant) |
| LLM fallback 1 | OpenAI (gpt-4o / gpt-4o-mini) |
| LLM fallback 2 | Together AI |
| Embeddings | OpenAI text-embedding-3-small |
| Catalog + vector | PostgreSQL 16 + pgvector |
| Cache / rate limit | Redis |
| Customer auth | Clerk |
| Partner API keys | argon2id-hashed (self) |
| Billing | Stripe |
| Infra | AWS (ECS Fargate, RDS, ElastiCache, API Gateway) |

See `PART3_PRODUCTION_GRADE_DESIGN.md` for the full design, and `LLM_PROVIDER_RESEARCH_REPORT.md` /
`AI_PRODUCT_RECOMMENDATION_STACK_REPORT.md` / `AI_PRODUCT_RECOMMENDATION_PROVIDER_TECHNICAL_REPORT.md`
for the deep-research provider reports.

## License

MIT
