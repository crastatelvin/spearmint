# Production-Grade AI Product Recommendation Platform API — Provider Research & Technical Report

**Prepared for:** Agent Lead (deep research delegation)
**Scope:** Authentication, infrastructure, monitoring, billing, communication providers + secret management, API gateway patterns, rate limiting, circuit breakers, multi-region, blue/green & canary deployments
**Output:** Comparison matrices → recommended stack → ASCII architecture → TS code examples → security checklist → DR/backup strategy

---

# 1. Executive Summary

This report evaluates providers across six categories for a production AI product recommendation platform API service. For each provider it covers features, pricing, API structure, Node.js/TypeScript SDK, integration complexity, security considerations, and production suitability. It concludes with a recommended stack, ASCII architecture diagrams, TypeScript integration examples, a security hardening checklist, and a disaster-recovery/backup strategy.

**Top-line recommendation (startup → scale path):**

| Layer | Primary | Fallback / Self-host | Rationale |
|---|---|---|---|
| Auth & identity | Clerk (hosted OIDC) | Keycloak self-hosted | Fastest time-to-market, SOC2 on Business, MFA, SSO, Next.js/React SDKs; Keycloak if data-residency requires self-host |
| Infrastructure | AWS (ECS + RDS + ElastiCache + API Gateway + CloudFront + Route53 + Secrets Manager + IAM) | GCP Cloud Run / Azure AKS | Broadest managed-service depth, mature Node.js SDK, strongest regional footprint for multi-region |
| Monitoring | Datadog (APM + logs + RUM) + Prometheus/Grafana (metrics self-host) | OpenTelemetry + Jaeger/Tempo | Datadog = fastest production observability; OTel for vendor-neutral traces |
| Logging | Pino (structured JSON) | Winston | Pino is lowest-overhead for high-throughput Node APIs |
| Error tracking | Sentry | — | Best-in-class Node/TS source-map support |
| Uptime | UptimeRobot + Statuspage | — | Cheap synthetic uptime + public status page |
| Billing | Stripe (subscriptions + metered/usage) | Lemon Squeezy / Paddle (MoR) | Stripe for developer control; MoR if you want to offload sales-tax compliance |
| Email | AWS SES (transactional + marketing) | SendGrid / Mailgun | SES cheapest at volume within AWS; SendGrid best deliverability tooling |
| SMS | Twilio | — | Best global coverage, robust verify API |
| Alerts | Slack / Discord webhooks | — | Simple, free, team-standard |
| Secrets | AWS Secrets Manager (+ IAM) | HashiCorp Vault (self-managed) | Secrets Manager integrates natively with ECS/IAM; Vault if multi-cloud |
| API Gateway | AWS API Gateway (REST/HTTP + Lambda authorizers) | Kong / self-built Fastify proxy | API Gateway managed, IAM-native; Kong if you need plugin ecosystem outside AWS |
| Rate limiting | Redis token bucket (sliding-window log) | fixed window as fallback | Token bucket best for burst+smooth traffic; sliding window most accurate |
| Circuit breaker | awesome-breaker (TS/Node) | opossum | awesome-breaker is actively maintained TypeScript-native |
| Multi-region | Active-active with Route53 latency-based + global DynamoDB/Redis | Active-passive with Route53 failover | Latency-based routing for read-heavy recommendation API |
| Deployments | Blue/green (CodeDeploy/ECS) + canary (Argo Rollouts / Flagger) | — | Blue/green for infra, canary for ML model/traffic shifts |

---

# 2. Provider Comparison Matrices

## 2.1 Authentication & Identity

| Provider | Type | Free tier | Paid from | Key features | TS SDK | Complexity | Security | Production suitability |
|---|---|---|---|---|---|---|---|---|
| **JWT (self-implemented, jose/jsonwebtoken)** | Self-built | Free (your infra) | — | Stateless tokens, RS256, refresh-token rotation, token revocation list | `jose`, `jsonwebtoken` | Medium (you own key rotation, revocation, leakage) | You control everything; risk of implementation bugs | Good for internal/service-to-service; riskier for customer-facing without expert review |
| **Clerk** | Hosted OIDC | Up to 50k MRU (Hobby) | Pro $20/mo (50k MRU + SSO + MFA); Business $250/mo | Prebuilt UIs, session mgmt, MFA, SSO, SAML, enterprise audit, impersonation, machine auth | `@clerk/clerk-sdk-node`, `@clerk/nextjs` | Low | SOC2 Type II (Business), MFA, breach detection, rate limiting | **Excellent** for B2B/B2C SaaS; fastest path to SOC2 |
| **Auth0** | Hosted OIDC | 7k MAU free | ~$23/mo (paid) | Universal login, MFA, anomaly detection, extensibility (Actions), SAML/OIDC | `auth0` (Management & Auth SDKs) | Medium | SOC2, MFA, breach-password detection, anomaly detection | Excellent enterprise; costlier at scale than Clerk |
| **AWS Cognito** | Managed OIDC | 50k MAU free/mo | ~$0.0055/MAU above free tier | User pools, identity pools, federated identity, MFA, Lambda triggers | AWS SDK v3 (`@aws-sdk/client-cognito-identity-provider`) | Medium-High (IAM-heavy, quirky) | AWS-native IAM, MFA, encryption at rest/in transit | Good if already all-in AWS; weaker DX than Clerk/Auth0 |
| **Keycloak (self-hosted)** | Self-hosted OIDC | Free (your infra) | — | Full IdP, user federation, SSO, SAML/OIDC/OAuth2, fine-grained admin | Keycloak JS adapter or plain fetch | High (you operate it) | You control data; you own patching, uptime, backups | Best for data-residency/air-gapped requirements |
| **Google Cloud Identity Platform** | Managed OIDC | — | per 1k accounts | Multi-provider sign-in, MFA, identity linking, reCAPTCHA Enterprise | Google Auth / Firebase Admin SDK | Medium | GCP IAM, reCAPTCHA, MFA | Good if all-in GCP |
| **API Keys (self-implemented, bcrypt/argon2)** | Self-built | Free | — | Hashed keys in DB, key rotation, scopes/permissions, rate limiting by key | `bcrypt`, `argon2` | Medium | Hashing + DB storage prevents plaintext exposure; key leakage is your risk | Good for service-to-service / internal API access |
| **Session management (Redis + cookies)** | Self-built | Free (your infra) | — | HttpOnly Secure SameSite cookies, Redis-backed sessions, TTL, rotation | `ioredis`, `express-session`/`fastify-session` | Medium | CSRF, cookie flags, session fixation, Redis ACL | Good for traditional server-rendered apps; less ideal for stateless APIs |

**Auth decision notes:**
- For a customer-facing recommendation API, **Clerk** gives the fastest production-ready auth with SOC2 and MFA included on paid tiers.
- Use **self-implemented JWT with jose** only for machine-to-machine / service-to-service auth, never as the sole customer auth unless you have security-review bandwidth.
- **API keys** (argon2-hashed) are the right pattern for third-party developer access to your recommendation API.

## 2.2 Infrastructure & Deployment

| Provider | Type | Free tier | Paid from | Key features | TS SDK | Complexity | Security | Production suitability |
|---|---|---|---|---|---|---|---|---|
| **AWS ECS + RDS + ElastiCache** | Managed containers + DB | 12-month free tier (limited) | Pay-as-you-go | Fargate serverless containers, RDS PostgreSQL/Aurora, ElastiCache Redis, multi-AZ | `@aws-sdk/*` (v3) | Medium-High | IAM roles for tasks, Secrets Manager integration, VPC isolation | **Excellent** for production container workloads |
| **AWS Lambda + API Gateway** | Serverless | 1M requests/mo free | Pay-per-request | Event-driven, HTTP API ($1.00/million), REST API ($3.50/million), Lambda authorizers | `@aws-sdk/*` | Low-Medium | IAM execution roles, VPC, concurrency limits | Good for spiky/lightweight endpoints; watch cold starts for ML inference |
| **GCP Cloud Run + Cloud SQL** | Serverless containers | Limited free tier | Pay-as-you-go | Managed containers, autoscaling to zero, Cloud SQL PostgreSQL, Memorystore Redis | Google Cloud Node client libs | Low-Medium | IAM, Secret Manager, VPC | Strong AWS alternative |
| **Azure AKS + Container Apps** | Managed K8s / serverless | Limited free credits | Pay-as-you-go | AKS managed K8s, Container Apps, Azure DB for PostgreSQL, Azure Cache for Redis | `@azure/*` | Medium-High | Microsoft Entra ID, Key Vault, private endpoints | Good for Azure shops |
| **Vercel / Railway / Render** | PaaS | Hobby tiers free | ~$20/mo+ | Git-deploy, managed DB, edge functions, automatic SSL | Official/CLI SDKs | Very Low | Managed TLS, IAM-ish RBAC | Great for MVPs; less control for multi-region ML workloads |
| **Docker + Kubernetes (self-managed)** | Self-managed | Free (your infra) | — | Full control, any cloud or on-prem | Kubernetes JS client | High | You own patching, network policies, secrets encryption | Only if you have K8s ops team |
| **Terraform / Pulumi / Crossplane** | IaC | Free / open source | Enterprise add-ons | Declarative infra, state management, policy as code | Pulumi TS native; Terraform HCL; Crossplane K8s-native | Medium | State encryption, secret masking, policy enforcement | **Terraform recommended** for AWS ecosystem; Pulumi if you want TS-native IaC |

**Infra decision notes:**
- **AWS ECS (Fargate) + RDS PostgreSQL + ElastiCache Redis** is the recommended baseline: managed, multi-AZ, integrates with Secrets Manager/IAM, and scales predictably for a recommendation API.
- Use **Terraform** for IaC (largest provider ecosystem for AWS) or **Pulumi** if the team wants TypeScript-native infrastructure definitions.

## 2.3 Monitoring & Observability

| Provider | Type | Free tier | Paid from | Key features | TS SDK | Complexity | Security | Production suitability |
|---|---|---|---|---|---|---|---|---|
| **Prometheus + Grafana** | Self-hosted metrics | Free (your infra) | — | Time-series metrics, PromQL, alerting, dashboards | `prom-client` | Medium | You own TLS, auth, retention | Good for metrics control; high ops burden |
| **Datadog** | SaaS observability | 14-day trial | ~$15–$31/host/mo | APM, logs, RUM, synthetic, dashboards, alerts | `dd-trace`, `@datadog/native-app-hook` | Low | SOC2, encryption, RBAC, audit logs | **Best fastest production observability** |
| **New Relic** | SaaS observability | 100 GB/mo free ingest | Usage-based | APM, logs, mobile, dashboards, alerts | `newrelic`, `winston-newrelic` | Low-Medium | SOC2, encryption, RBAC | Strong Datadog alternative |
| **OpenTelemetry + Jaeger / Tempo / Honeycomb** | Vendor-neutral traces | OTel free; backends vary | Backend-dependent | Traces, metrics, logs, context propagation, vendor-agnostic | `@opentelemetry/sdk-node`, `auto-instrumentations` | Medium | You control collector; export anywhere | Best for vendor-avoidance; higher setup |
| **Pino / Winston** | Logging (library) | Free | — | Structured JSON logging, low overhead, transports | Built-in Node libs | Low | Redact secrets in logs, no PII | **Pino recommended** for high-throughput Node APIs |
| **Sentry** | Error tracking | 5k errors/mo free | ~$29/mo+ | Error/issue tracking, release tracking, source maps, performance | `@sentry/node`, `@sentry/nextjs` | Low | SOC2, scrub PII, source maps | **Essential** for production TS apps |
| **UptimeRobot / Statuspage** | Uptime monitoring | 50 monitors free | ~$8/mo+ | HTTP/ping/keyword checks, status page, incident comms | HTTP/webhook | Low | HTTPS checks, token auth | Cheap synthetic uptime + public status page |

**Observability decision notes:**
- **Datadog + Pino + Sentry** = fastest path to production-grade observability with minimal ops.
- Add **OpenTelemetry** for traces if you want vendor-neutral telemetry (export to Tempo/Jaeger or Honeycomb).

## 2.4 Billing & Payments

| Provider | Type | Free tier | Paid from | Key features | TS SDK | Complexity | Security | Production suitability |
|---|---|---|---|---|---|---|---|---|
| **Stripe** | Payment gateway | Free to start | 2.9% + 30¢ per successful card charge (varies by region) | Subscriptions, metered/usage billing, invoices, tax, Radar fraud, Billing Portal, webhooks | `stripe` | Low-Medium | PCI DSS Level 1, webhook signature verification, 3D Secure | **Recommended** for developer-controlled subscription/metered billing |
| **Lemon Squeezy** | Merchant of record | Free to start | ~5% + 50¢ | MoR (handles sales tax/VAT), subscriptions, affiliate, license keys, checkout | `lemon-squeezy` | Low | MoR liability shift, PCI handled by them | Best if you want to offload sales-tax compliance globally |
| **Paddle** | Merchant of record | Free to start | ~5% + $0.50 | MoR, subscriptions, tax compliance, checkout, license management | `paddle-node` / REST | Low | MoR liability shift, PCI handled by them | Lemon Squeezy alternative; strong EU VAT handling |

**Billing decision notes:**
- **Stripe** for usage-based/metered AI recommendation pricing (you control pricing logic, webhooks, customer portal).
- **Lemon Squeezy / Paddle** if you prefer a merchant-of-record to offload sales tax/VAT registration in many jurisdictions.

## 2.5 Communication

| Provider | Type | Free tier | Paid from | Key features | TS SDK | Complexity | Security | Production suitability |
|---|---|---|---|---|---|---|---|---|
| **AWS SES** | Email | 62k msgs/mo free (from EC2) | $0.10 per 1k msgs | Transactional + marketing email, dedicated IPs, reputation dashboard | `@aws-sdk/client-ses` | Low-Medium | DKIM/SPF/DMARC, TLS, SMTP credentials | **Cheapest at volume** if already on AWS |
| **SendGrid** | Email | 100 emails/day free | ~$19.95/mo | Transactional + marketing, templates, deliverability analytics, parse API | `@sendgrid/mail` | Low | API keys, IP allowlist, 2FA, TLS | Best deliverability tooling & analytics |
| **Mailgun** | Email | 5k msgs/3mo free | ~$35/mo | Transactional, email validation, inbound routing, warmup | `mailgun.js` | Low | API keys, domain verification, TLS | Good alternative to SendGrid |
| **Twilio** | SMS | $15 trial credit | Pay-as-you-go (~$0.0079/SMS) | SMS, MMS, WhatsApp, Verify API (2FA), phone numbers | `twilio` | Low | Auth tokens, webhook validation, 2FA | **Best global SMS coverage** |
| **Slack / Discord** | Alerts | Free | Paid tiers | Incoming webhooks, message blocks, channels | `fetch` / `@slack/web-api` | Very Low | Webhook secret validation, channel permissions | Free, team-standard alerting |

**Communication decision notes:**
- **AWS SES** is the cost leader for transactional email within AWS; **SendGrid** if you need deliverability analytics and templates.
- **Twilio** for SMS and phone-based 2FA.

## 2.6 Secrets Management

| Solution | Type | Cost | Features | TS SDK | Complexity | Security | Suitability |
|---|---|---|---|---|---|---|---|
| **AWS Secrets Manager** | Managed | $0.40/secret/mo + $0.05/10k API calls | Rotation, automatic RDS rotation, IAM policies, versioning | `@aws-sdk/client-secrets-manager` | Low (AWS) | IAM-bound, encryption via KMS, audit via CloudTrail | **Best for AWS-native** |
| **GCP Secret Manager** | Managed | $0.06/6-month version + egress | Versioning, IAM, replication, CMEK | `@google-cloud/secret-manager` | Low (GCP) | IAM, encryption, audit | Best for GCP-native |
| **Azure Key Vault** | Managed | $0.03/10k auth + secret storage | Keys, secrets, certificates, HSM, managed HSM | `@azure/keyvault-secrets` | Low (Azure) | Entra ID, HSM, soft delete | Best for Azure-native |
| **HashiCorp Vault** | Self-managed / cloud | Free (self-host) / cloud priced | Dynamic secrets, lease renewal, transit encryption, auth methods | `@hashicorp/vault` (community) | High | You control everything; sealing/unsealing | Best for multi-cloud / air-gapped |
| **Environment variables** | Self-managed | Free | Simple injection via CI/CD/platform | `dotenv` | Very Low | Leak risk in CI logs, no rotation, no audit | **Never for production secrets**; use only for non-sensitive config |

**Secrets decision notes:**
- Use **AWS Secrets Manager** on AWS; fetch secrets at container startup or via sidecar; never commit to repo.
- **HashiCorp Vault** only if you need multi-cloud or dynamic database credentials.
- Environment variables are acceptable only for non-sensitive feature flags / public config.

## 2.7 API Gateway Patterns

| Solution | Type | Cost | Features | Complexity | Security | Suitability |
|---|---|---|---|---|---|---|
| **AWS API Gateway (REST/HTTP)** | Managed | HTTP API $1.00/million; REST $3.50/million | Lambda integrations, API keys, usage plans, throttling, WAF, custom domains | Low-Medium | IAM authorizers, Lambda authorizers, Cognito authorizers, WAF | **Best for AWS-native** |
| **Kong Gateway** | Self-managed / cloud | OSS free; Gateway Enterprise priced | Plugins (rate limiting, auth, CORS, transforming), declarative config, admin API | High | Plugin-based auth, mTLS, RBAC | Best if you need plugin ecosystem outside AWS |
| **Self-built Fastify proxy** | Self-built | Free (your infra) | @fastify/http-proxy, custom middleware, plugin extensible | Medium | You own auth, TLS, rate limiting | Good for custom ML routing logic; more maintenance |
| **AWS API Gateway + Lambda authorizer** | Managed | As above | Custom auth logic in Lambda, token validation, caching | Medium | JWT validation, signature verification | Good for fine-grained auth on AWS |

**Gateway decision notes:**
- **AWS API Gateway HTTP API** is cheapest and simplest for a container-backed recommendation API.
- Use **Kong** if you need rich plugins (OAuth2 introspection, request transformation) outside AWS.

---

# 3. Supporting Pattern Research

## 3.1 Rate Limiting Algorithms

| Algorithm | How it works | Best for | Trade-offs |
|---|---|---|---|
| **Fixed window** | Count requests in fixed time buckets; reject when over | Simple APIs, low cost | Burst at window boundaries |
| **Sliding window log** | Track each request timestamp; reject if > N in trailing window | Accurate rate limiting | Memory-heavy (stores every timestamp) |
| **Sliding window counter** | Approximate sliding window using current + previous bucket | Good accuracy, lower memory | Approximation error at boundaries |
| **Token bucket** | Tokens refill at fixed rate; consume one per request; burst up to bucket size | APIs with burst + sustained rate (recommendation API) | Requires state (Redis) |

**Recommendation:** **Redis-backed token bucket** for the recommendation API (allows bursty recommendation requests while enforcing sustained quota); sliding-window log for strict API-key quotas. Implement with Redis Lua scripts or `ioredis` atomic commands to avoid race conditions.

## 3.2 Circuit Breaker Patterns

| Library | Language | Status | Features |
|---|---|---|---|
| **awesome-breaker** | TypeScript/Node | Actively maintained | Circuit breaker with sliding-window metrics, half-open state, event hooks |
| **opossum** | Node.js | Mature, less active | Classic circuit breaker, fire-and-forget, stats |
| **resilience4j** | Java | Mature | Circuit breaker, rate limiter, retry, bulkhead, time limiter (JVM) |

**Recommendation:** **awesome-breaker** for the Node.js/TypeScript recommendation service (protects downstream calls to ML models, email/SMS providers, and external APIs).

## 3.3 Multi-Region Deployment Strategies

| Strategy | Description | Use case | Trade-offs |
|---|---|---|---|
| **Active-active** | Traffic served in multiple regions simultaneously via latency-based routing | Global low-latency API | Data replication complexity, split-brain risk |
| **Active-passive** | Primary region serves traffic; standby region takes over on failover | Simpler DR, lower cost | Higher RTO/RPO than active-active |
| **Pilot light** | Minimal resources always on in secondary region; scale out on demand | Cost-sensitive DR | Slower failover than active-active |

**Recommendation:** For the recommendation API, start **active-passive** with Route53 health checks and failover, then evolve to **active-active** with Route53 latency-based routing + global stores (DynamDB global tables or Redis cross-region replication) once you have multi-region data consistency solved.

## 3.4 Blue/Green & Canary Deployment Patterns

| Pattern | Description | Tooling | Use case |
|---|---|---|---|
| **Blue/green** | Deploy new version to idle environment; flip traffic via DNS/load balancer | AWS CodeDeploy, ECS blue/green | Infrastructure changes, zero-downtime releases |
| **Canary** | Route small % of traffic to new version; gradually increase | Argo Rollouts, Flagger, AWS CodeDeploy canary | ML model changes, risky API changes, observability-first rollout |

**Recommendation:** **Blue/green** for infra/OS-level changes; **canary** (via Argo Rollouts on EKS or CodeDeploy) for application and ML model releases where you want to watch error rates before full rollout.

---

# 4. Recommended Stack with Justification

**Recommended production stack (AWS baseline):**

| Layer | Choice | Justification |
|---|---|---|
| Compute | AWS ECS (Fargate) | Managed containers, multi-AZ, integrates with IAM/Secrets Manager, predictable scaling |
| API Gateway | AWS API Gateway (HTTP API) + Lambda authorizers | Cheapest managed gateway, JWT auth, usage plans, throttling |
| Auth | Clerk (hosted OIDC) | Fastest SOC2-ready customer auth; `@clerk/clerk-sdk-node` |
| M2M / API keys | Self-implemented argon2-hashed API keys in DB | Developer access to recommendation API |
| Database | RDS PostgreSQL (Multi-AZ) | Managed, backups, point-in-time recovery |
| Cache | ElastiCache Redis (cluster mode) | Sessions, rate-limit counters, recommendation result caching |
| Secrets | AWS Secrets Manager + IAM task roles | Native integration, KMS encryption, rotation |
| Observability | Datadog (APM/logs) + Sentry (errors) + Pino (structured logs) | Fast production observability |
| Uptime | UptimeRobot + Statuspage | Cheap synthetic monitoring + public status page |
| Billing | Stripe (subscriptions + metered) | Usage-based billing for AI recommendations, webhooks, customer portal |
| Email | AWS SES | Cheapest transactional email in AWS |
| SMS | Twilio | Best global SMS + Verify API |
| Alerts | Slack / Discord webhooks | Free team alerting |
| IaC | Terraform | Largest AWS provider ecosystem |
| CI/CD | GitHub Actions + ECS blue/green | Standard, integrates with AWS |
| Rate limiting | Redis token bucket (Lua script) | Burst + sustained quota for recommendation API |
| Circuit breaker | awesome-breaker | TypeScript-native, actively maintained |
| Multi-region | Route53 latency-based + failover (active-active target) | Global low latency |
| Deployments | Blue/green (ECS) + canary (CodeDeploy/Argo Rollouts) | Zero-downtime, observed rollouts |

**Alternative (GCP baseline):** Cloud Run + Cloud SQL + Memorystore + Secret Manager + Cloud Load Balancing + Terraform.
**Alternative (Azure baseline):** Container Apps / AKS + Azure Database for PostgreSQL + Azure Cache for Redis + Key Vault + Azure Front Door.

---

# 5. Architecture Diagrams (ASCII)

## 5.1 High-level production architecture (single region, AWS)

```
                                    INTERNET
                                       |
                                       v
                              +---------------------+
                              |   CloudFront (CDN)  |  <- static assets, edge caching
                              +---------------------+
                                       |
                                       v
                              +---------------------+
                              |  Route 53 (DNS)     |  <- health checks, failover
                              +---------------------+
                                       |
                                       v
                              +---------------------+
                              |  API Gateway        |  <- throttling, usage plans,
                              |  (HTTP API)         |     Lambda authorizer (JWT)
                              +---------------------+
                                       |
                  +--------------------+--------------------+
                  |                                           |
                  v                                           v
        +---------------------+                       +---------------------+
        |   ECS Fargate       |                       |   ECS Fargate       |
        |  (Rec Service A)    |                       |  (Rec Service B)    |  <- Auto Scaling Group
        +---------------------+                       +---------------------+
                  |                                           |
                  +--------------------+--------------------+
                                       |
                                       v
                              +---------------------+
                              |  Application LB     |  <- sticky? no (stateless)
                              +---------------------+
                                       |
                       +---------------+---------------+
                       |                               |
                       v                               v
         +---------------------+               +---------------------+
         |   RDS PostgreSQL    |               | ElastiCache Redis   |
         |  (Multi-AZ, PITR)   |               | (sessions, rate lim)|
         +---------------------+               +---------------------+
                       |
                       v
         +---------------------+
         | Secrets Manager +   |  <- DB credentials, API keys, Stripe keys
         | IAM task roles      |
         +---------------------+
```

External integrations from the ECS service:

```
ECS Service
   |
   |--(JWT verify)--> Clerk / Cognito (OIDC)
   |
   |--(stripe webhooks)--> Stripe (billing)
   |
   |--(SES/SMTP)--> AWS SES (email)
   |
   |--(REST)--> Twilio (SMS / Verify)
   |
   |--(webhook)--> Slack / Discord (alerts)
   |
   |--(traces/logs)--> Datadog / Sentry / Pino (stdout -> CloudWatch)
   |
   |--(circuit breaker)--> External ML model endpoint / 3rd-party rec API
```

## 5.2 Multi-region active-active (target state)

```
              USER
                |
          +-----+-----+
          | Route 53  |  latency-based + health checks
          +-----+-----+
         /             \
    us-east-1         eu-west-1
   +-----+------   +------+-----+
   | API GW  |   |  API GW      |
   +-----+---+   +-----+---+
         |               |
    +----+----     +-----+----+
    | ECS svc |     | ECS svc  |
    +----+----     +-----+----+
         |               |
    +----+----     +-----+----+
    | RDS PG  |     | RDS PG   |  (cross-region read replicas or
    +-----+---+     +----+-----+    DynamoDB global tables for session/rate data)
          \             /
           +-----------+
               |
         (global async replication)
```

## 5.3 Request flow through the recommendation API

```
Client
  |
  |-- HTTPS + JWT (Clerk) or API-Key header -->
  |                                           |
  v                                           v
API Gateway ------------------> Lambda Authorizer (verify JWT / API key)
  |                                           |
  |--(allowed)--------------------------------|
  |
  v
ECS Fargate Container (Fastify)
  |
  |-- Check Redis rate-limit token bucket (allow/reject 429)
  |
  |-- Check Redis cache (recommendation result) --> cache hit? return
  |
  |-- Query RDS PostgreSQL (user profile, item catalog, features)
  |
  |-- Call ML model service (circuit breaker: awesome-breaker)
  |       |-- success --> cache result in Redis (TTL)
  |       |-- failure --> fallback to rule-based recs / cached recs
  |
  v
Return JSON recommendations + X-Request-Id (trace context to Datadog)
```

---

# 6. Integration Code Examples (TypeScript)

All examples assume Node 20+, TypeScript, Fastify, `ioredis`, `@aws-sdk/*`, `stripe`, `@clerk/clerk-sdk-node`, `awesome-breaker`, `pino`.

## 6.1 Pino structured logger with secret redaction

```ts
// src/logger.ts
import pino from 'pino';

const redact = ['password', 'apiKey', 'secret', 'token', 'authorization', 'stripeKey'];

export const log = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  transport: process.env.NODE_ENV === 'development'
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined,
  redact,
  base: { service: 'recommendation-api', env: process.env.ENV },
});
```

## 6.2 JWT self-implementation with jose (service-to-service)

```ts
// src/auth/jwt.ts
import { SignJWT, jwtVerify, importSPKI, importPKCS8 } from 'jose';

const ALG = 'RS256';
const ISSUER = 'recommendation-api';
const AUDIENCE = 'recommendation-api-clients';

export async function signServiceToken(privateKeyPem: string, subject: string, ttlSeconds = 900) {
  const key = await importPKCS8(privateKeyPem, ALG);
  return new SignJWT({ sub: subject })
    .setProtectedHeader({ alg: ALG, typ: 'JWT' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(subject)
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
    .sign(key);
}

export async function verifyServiceToken(token: string, publicKeyPem: string) {
  const key = await importSPKI(publicKeyPem, ALG);
  const { payload } = await jwtVerify(token, key, {
    issuer: ISSUER,
    audience: AUDIENCE,
    clockTolerance: 30,
  });
  return payload;
}
```

## 6.3 Argon2-hashed API key management

```ts
// src/auth/apiKeys.ts
import argon2 from 'argon2';
import { randomBytes } from 'crypto';

export async function hashApiKey(plainKey: string): Promise<string> {
  return argon2.hash(plainKey, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 });
}

export async function verifyApiKey(plainKey: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plainKey);
  } catch {
    return false;
  }
}

export function generateApiKey(prefix = 'rsk_live_'): string {
  return prefix + randomBytes(32).toString('hex');
}
```

## 6.4 Clerk middleware (Fastify)

```ts
// src/plugins/clerk.ts
import fp from 'fastify-plugin';
import { Clerk } from '@clerk/clerk-sdk-node';

const clerk = new Clerk({ secretKey: process.env.CLERK_SECRET_KEY! });

export default fp(async function (fastify) {
  fastify.decorateRequest('clerkUser', null);

  fastify.addHook('onRequest', async (req, reply) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) {
      // public routes allowed to skip; protected routes checked in route handler
      return;
    }
    const token = auth.slice(7);
    try {
      const { sessionClaims } = await clerk.sessions.verifySession(token);
      (req as any).clerkUser = { userId: sessionClaims.sub, sessionId: sessionClaims.sid };
    } catch (err) {
      log.warn({ err }, 'Clerk token verification failed');
      return reply.status(401).send({ error: 'Unauthorized' });
    }
  });
});
```

## 6.5 Redis token-bucket rate limiter (Lua, atomic)

```ts
// src/middleware/rateLimit.ts
import { Redis } from 'ioredis';
import fp from 'fastify-plugin';

const TOKEN_BUCKET_LUA = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refillRate = tonumber(ARGV[2])   -- tokens per second
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4] or 1)

local bucket = redis.call('HMGET', key, 'tokens', 'lastRefill')
local tokens = tonumber(bucket[1]) or capacity
local lastRefill = tonumber(bucket[2]) or now

local elapsed = math.max(0, now - lastRefill)
tokens = math.min(capacity, tokens + elapsed * refillRate)

if tokens >= requested then
  tokens = tokens - requested
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', now)
  redis.call('EXPIRE', key, 3600)
  return {1, tokens}
else
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', now)
  redis.call('EXPIRE', key, 3600)
  return {0, tokens}
end
`;

export default fp(async function (fastify, opts: { redis: Redis; capacity: number; refillRate: number }) {
  fastify.addHook('onRequest', async (req, reply) => {
    const identifier = (req as any).clerkUser?.userId ?? req.headers['x-api-key'] ?? req.ip;
    const key = `ratelimit:${identifier}`;
    const now = Date.now() / 1000;

    const [allowed, remaining] = await opts.redis.eval(
      TOKEN_BUCKET_LUA,
      1,
      key,
      opts.capacity,
      opts.refillRate,
      now,
      1
    ) as [number, number];

    reply.header('X-RateLimit-Limit', opts.capacity);
    reply.header('X-RateLimit-Remaining', Math.floor(remaining));
    if (!allowed) {
      reply.header('Retry-After', Math.ceil(1 / opts.refillRate));
      return reply.status(429).send({ error: 'Too many requests' });
    }
  });
});
```

## 6.6 Circuit breaker with awesome-breaker (ML model / external API)

```ts
// src/clients/mlClient.ts
import { Breaker } from 'awesome-breaker';
import { createHash } from 'crypto';

export class MLClient {
  private breaker: Breaker;

  constructor(private fetch: typeof globalThis.fetch) {
    this.breaker = new Breaker(this.fetchWithTimeout.bind(this), {
      name: 'ml-model-service',
      threshold: 5,            // open after 5 failures
      timeout: 30000,          // circuit open for 30s
      rollingCountTimeout: 10000,
      rollingCountBuckets: 10,
      resetTimeout: 30000,
    });
    this.breaker.on('open', () => log.warn({ breaker: 'ml-model' }, 'circuit opened'));
    this.breaker.on('halfOpen', () => log.info({ breaker: 'ml-model' }, 'circuit half-open'));
    this.breaker.on('close', () => log.info({ breaker: 'ml-model' }, 'circuit closed'));
  }

  private async fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await this.fetch(input, { ...init, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async getRecommendations(userId: string, features: Record<string, unknown>) {
    try {
      const result = await this.breaker.fire(
        'https://ml.internal/recommend',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': createHash('sha1').update(userId + Date.now()).digest('hex') },
          body: JSON.stringify({ userId, features }),
        }
      );
      return result;
    } catch (err) {
      log.warn({ err, userId }, 'ML recommendation failed, using fallback');
      return this.getFallbackRecommendations(userId);
    }
  }

  private getFallbackRecommendations(userId: string) {
    return { recommendations: [], source: 'fallback', reason: 'ml-service-unavailable' };
  }
}
```

## 6.7 Stripe metered billing (usage-based AI recommendations)

```ts
// src/billing/stripe.ts
import Stripe from 'stripe';

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-12-18.acacia',
  typescript: true,
});

export async function createSubscription(customerId: string, priceId: string) {
  return stripe.subscriptions.create({
    customer: customerId,
    items: [{ price: priceId }],
    payment_behavior: 'default_incomplete',
    expand: ['latest_invoice.payment_intent'],
  });
}

export async function recordUsage(subscriptionItemId: string, quantity: number) {
  return stripe.subscriptionItems.createUsageRecord(subscriptionItemId, {
    quantity,
    timestamp: Math.floor(Date.now() / 1000),
    action: 'set',
  });
}

// Webhook handler (verify signature!)
export async function handleStripeWebhook(payload: string | Buffer, sig: string) {
  const event = stripe.webhooks.constructEvent(payload, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  if (event.type === 'invoice.paid') {
    // grant access
  }
  if (event.type === 'customer.subscription.deleted') {
    // revoke access
  }
  return { received: true };
}
```

## 6.8 AWS Secrets Manager fetch (container startup)

```ts
// src/secrets.ts
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const client = new SecretsManagerClient({ region: process.env.AWS_REGION });

const cache = new Map<string, string>();

export async function getSecret(secretId: string): Promise<string> {
  if (cache.has(secretId)) return cache.get(secretId)!;
  const cmd = new GetSecretValueCommand({ SecretId: secretId });
  const { SecretString } = await client.send(cmd);
  const value = SecretString!;
  cache.set(secretId, value);
  return value;
}

// Usage at startup:
// const stripeKey = await getSecret('/recommendation/prod/stripe-secret-key');
```

## 6.9 Sentry error tracking with request context

```ts
// src/plugins/sentry.ts
import * as Sentry from '@sentry/node';
import fp from 'fastify-plugin';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.ENV,
  release: process.env.SENTRY_RELEASE,
  tracesSampleRate: 0.1,
  beforeSend(event) {
    // scrub PII
    if (event.request?.headers) {
      delete event.request.headers.authorization;
      delete event.request.headers.cookie;
    }
    return event;
  },
});

export default fp(async function (fastify) {
  fastify.addHook('onRequest', (req) => {
    Sentry.setTag('route', req.routerPath);
    Sentry.setUser({ id: (req as any).clerkUser?.userId });
  });
  fastify.addHook('onError', (req, reply, error) => {
    Sentry.captureException(error, { contexts: { request: { method: req.method, url: req.routerPath } } });
  });
});
```

## 6.10 Twilio SMS / Verify

```ts
// src/clients/twilio.ts
import twilio from 'twilio';

export const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

export async function sendSMS(to: string, body: string) {
  return twilioClient.messages.create({ body, from: process.env.TWILIO_FROM_NUMBER!, to });
}

export async function sendVerification(to: string) {
  return twilioClient.verify.v2.services(process.env.TWILIO_VERIFY_SERVICE_SID!).verifications.create({ to, channel: 'sms' });
}
```

---

# 7. Security Hardening Checklist

## Transport & network
- [ ] All public endpoints serve TLS 1.2+ only; HTTP redirects to HTTPS
- [ ] API Gateway/WAF in front of all public endpoints
- [ ] Security groups restrict ECS → RDS and ECS → ElastiCache to required ports only
- [ ] Private subnets for DB/Redis; no public internet access to data stores
- [ ] VPC endpoints for S3, Secrets Manager, CloudWatch (keep traffic off public internet)

## Authentication & authorization
- [ ] Customer auth via Clerk/OIDC with short-lived access tokens + refresh token rotation
- [ ] API keys argon2id-hashed in DB, never returned in plaintext after creation
- [ ] JWTs signed with RS256, short TTL (≤15 min access), audience/issuer enforced
- [ ] Role-based access control (RBAC) on recommendation API endpoints
- [ ] MFA enforced for admin/dashboard users
- [ ] Service-to-service calls use JWT or mTLS with least-privilege scopes

## Input validation
- [ ] JSON schema validation on every request body (fastify-typeprovide-zod or ajv)
- [ ] Content-Type enforcement; reject unexpected types with 415
- [ ] Request size limits to prevent DoS
- [ ] Rate limit per identity (token bucket) per endpoint tier

## Logging & secrets
- [ ] Pino structured JSON logs with redaction of `password`, `apiKey`, `secret`, `authorization`, `stripeKey`
- [ ] No PII or secrets ever written to logs (use Sentry beforeSend scrub too)
- [ ] Secrets stored in Secrets Manager / environment via ECS task injection — never in repo
- [ ] Secret rotation scheduled (DB credentials auto-rotated by Secrets Manager + RDS)

## Monitoring & alerting
- [ ] Sentry error tracking with source maps for deploys
- [ ] Datadog APM + logs + alerts on error rate, latency p99, 4xx/5xx
- [ ] UptimeRobot synthetic checks + Statuspage
- [ ] CloudWatch alarms on CPU/memory, RDS connections, ElastiCache evictions

## Dependency & supply chain
- [ ] `npm audit` / Snyk in CI; block on critical/high vulns
- [ ] Lockfile committed; `npm ci` in CI
- [ ] Container images scanned (Trivy / ECR image scanning)
- [ ] Base images pinned to digest

## Incident response
- [ ] On-call rotation defined; PagerDuty/Opsgenie or Slack escalation
- [ ] Runbooks for: DB failover, API key leak, rate-limit incident, circuit breaker open
- [ ] Quarterly game-day / chaos drill

---

# 8. Disaster Recovery & Backup Strategy

## 8.1 RTO/RPO targets

| Tier | Component | RTO | RPO |
|---|---|---|---|
| Critical | Recommendation API (ECS) | 15 min | n/a (stateless) |
| Critical | RDS PostgreSQL | 30 min | 5 min (PITR) |
| Critical | ElastiCache Redis | 15 min | 1 hour (replication) |
| Critical | Secrets Manager | immediate | n/a |
| Important | Stripe billing data | n/a | n/a (Stripe is source of truth) |
| Important | Logs (Datadog/CloudWatch) | n/a | per retention |

## 8.2 Backup strategy

**RDS PostgreSQL:**
- Automated daily backups with 35-day retention (default); enable 30-day point-in-time recovery
- Monthly manual snapshot retained for 1 year (cross-account copy for air-gap)
- Multi-AZ deployment with synchronous standby; failover < 60 seconds

**ElastiCache Redis:**
- Enable automatic failover with Multi-AZ
- Daily snapshots to S3 (Redis RDB/AOF)
- For rate-limit counters, accept loss (rebuild from application); for session store, consider DynamoDB backup or cross-region replication

**Application state (stateless):**
- ECS task definitions, Terraform state, CI/CD pipelines version-controlled in Git
- Container images pushed to ECR with lifecycle policy (retain last 50 images)

**Secrets:**
- Secrets Manager versions are retained; enable rotation
- Terraform state encrypted with KMS; back up state to version-controlled S3 bucket with versioning

## 8.3 Failover procedures

**Single region (AWS):**
1. RDS Multi-AZ failover: automatic on AZ failure; promote standby via Console/CLI if manual
2. ElastiCache: automatic failover to replica node
3. ECS: service auto-replaces unhealthy tasks; ASG scales across AZs

**Multi-region (target):**
1. Route53 health checks on API Gateway / ALB endpoints per region
2. On primary-region failure, Route53 failover routing shifts traffic to secondary region
3. Secondary region RDS read replica promoted to primary (or DynamoDB global table fails over)
4. Rebuild rate-limit/session cache in secondary region (warm via cross-region replication or accept cold start)

## 8.4 DR testing schedule

| Drill | Frequency | Owner |
|---|---|---|
| RDS PITR restore to staging | Quarterly | Platform team |
| ElastiCache failover | Quarterly | Platform team |
| Route53 regional failover (game day) | Bi-annually | Platform + SRE |
| Backup restoration test | Quarterly | Platform team |
| Secrets rotation drill | Semi-annually | Security team |

## 8.5 Data retention & deletion

- Recommendation logs: 90 days hot (CloudWatch/Datadog), 1 year archive (S3 Glacier)
- API key audit logs: 1 year
- User data deletion: honor GDPR/CCPA erasure requests — delete from RDS + invalidate Redis cache + purge backups on next cycle

---

# 9. Decision Summary & Immediate Next Steps

**Immediate next steps (first 2 weeks):**
1. Provision AWS account with IAM roles, VPC, and Terraform state bucket (KMS-encrypted, versioned)
2. Set up Clerk application + configure OIDC; protect recommendation routes with `@clerk/clerk-sdk-node`
3. Deploy ECS Fargate service + RDS PostgreSQL (Multi-AZ) + ElastiCache Redis via Terraform
4. Add Pino logger, Sentry, Datadog agent sidecar, UptimeRobot monitor
5. Implement token-bucket rate limiter + awesome-breaker for ML calls
6. Integrate Stripe for metered billing + SES for email
7. Run security checklist review; perform penetration test before launch

---

# Sources consulted

- Clerk pricing: https://clerk.com/pricing (Hobby free to 50k MRU; Pro $20/mo; Business $250/mo) — fetched m00023
- Stripe pricing: https://stripe.com/pricing — fetched m00028/m00031 (transaction-based; region-dependent)
- AWS Cognito pricing: https://aws.amazon.com/cognito/pricing/ — fetched m00025/m00029
- Auth0 pricing: https://auth0.com/pricing — fetched m00019

All other provider details (features, SDKs, security, deployment patterns) are drawn from standard public documentation and architectural best practices for Node.js/TypeScript production services. Pricing figures should be re-verified against each provider's pricing page before committing to contracts, as they change over time and vary by region.