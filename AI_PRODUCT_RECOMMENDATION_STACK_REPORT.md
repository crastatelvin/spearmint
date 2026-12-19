# Production-Grade AI Product Recommendation Platform
## Technical Report: Vector Databases, Caching, and Storage Providers

**Date:** 2026-12-18  
**Prepared by:** Agent delegation — Lead team  
**Scope:** Vector DBs, caching, product catalog DB, embedding providers, vector indexes, hybrid search, catalog sync, multi-tenant isolation

---

## Executive Summary

| Layer | Primary Recommendation | Alternative(s) |
|-------|----------------------|----------------|
| Vector DB / semantic search | **pgvector** (PostgreSQL + pgvector, hosted on Neon or Supabase) | Pinecone (serverless), Qdrant, Redis (RedisVL) |
| Product catalog / main DB | **PostgreSQL 16** (Neon / AWS RDS / Google Cloud SQL) | MongoDB Atlas, DynamoDB |
| Caching (session, API keys, quotas, hot catalog) | **Redis** (Upstash / Redis Cloud / ElastiCache) | Memcached (simple key-value only) |
| Edge / static asset cache | **Cloudflare** (Workers + R2 + KV) | CloudFront, Fastly, Vercel Edge |
| Embeddings (primary) | **OpenAI text-embedding-3-small** (1536 dims) | text-embedding-3-large, Voyage AI, Cohere embed-v3, BGE-local |

**Justification:** For a product recommendation platform, the vector index should live *next to* the relational product catalog so that semantic search can be combined with structured filters (price range, category, availability, tenant) in a single SQL query with transactional consistency. pgvector on PostgreSQL delivers this natively. Pinecone/Qdrant are excellent alternatives when vector scale exceeds PostgreSQL comfort (~10M+ vectors) or when you want a dedicated vector infra team boundary.

---

## 1. Provider Comparison Matrices

### 1.1 Vector Databases / Embedding Storage

| Provider | Deployment | Features | SDK (Node/TS) | Scalability | Consistency | Regional | Ops Complexity | Best For |
|----------|-----------|----------|---------------|-------------|-------------|----------|----------------|----------|
| **pgvector** | PostgreSQL extension (self-hosted, RDS, Cloud SQL, Supabase, Neon, Timescale) | HNSW + IVFFlat indexes, exact + approx NN, hybrid SQL + vector, transactional, JSONB metadata, full-text + vector in one query | `pg`, `pg-promise`, `drizzle`, `prisma`, `sequelize` | Vertical (single node) to ~10M vectors; read replicas for scale | Strong (ACID, PostgreSQL) | Every region Postgres runs | Low (standard Postgres ops) | **Catalog + semantic search combined; multi-tenant RLS** |
| **Pinecone** | Fully managed (serverless + pod-based) | Managed HNSW, metadata filtering, namespaces (tenancy), hybrid search, serverless auto-scale | Official `@pinecone-database/pinecone` | Near-unlimited (serverless) | Eventual (default), strong on pod index writes | AWS us-east-1, us-west-2, eu-west-1, etc. (serverless: more regions) | Very Low (fully managed) | Pure vector search at huge scale; separate infra boundary |
| **Qdrant** | Self-hosted (Docker/K8s) or managed (Qdrant Cloud) | HNSW, IVF_PQ, quantization (scalar/binary/product), payload filtering, recommendations API, dynamic sharding | Official `@qdrant/js-client-rest` (REST) + gRPC | Horizontal sharding, replication | Tunable (read consistency levels) | Any region you deploy | Medium (self-hosted); Low (managed) | Self-hosted control, quantization for cost, hybrid payload+vector |
| **Weaviate** | Self-hosted or managed (WCD) | GraphQL + REST, vector + object hybrid, generative search (RAG), modules for vectorization (OpenAI, Cohere, etc.) | Official `weaviate-client` (TS) | Horizontal (sharding) | Eventual (shard replication) | Any region (self-hosted); managed regions vary | Medium | Object-centric data, RAG, generative search use cases |
| **Milvus** | Self-hosted or Zilliz Cloud | HNSW, IVFFlat, IVFPQ, disk ANN, GPU indexing, time travel, multi-tenancy via partitions | Official `@zilliz/milvus2-sdk-node` | Petabyte-scale, distributed | Tunable consistency | Any region (self-hosted); Zilliz managed regions | High (self-hosted); Low (Zilliz) | Massive scale (100M+ vectors), GPU acceleration |
| **ChromaDB** | Self-hosted (local/Docker) | Simple embedding store, HNSW, metadata filtering, embedded mode | Official `chromadb` (Python first; community TS clients) | Single-node focused | Eventual | Local / self-hosted regions | Low | Prototyping, local dev, small-scale |
| **Redis (RedisVL / RedisJSON)** | Self-hosted or managed (ElastiCache, Memorystore, Redis Cloud, Upstash) | HNSW vector search (RedisStack), JSON documents, pub/sub, TTL, Lua scripting | `ioredis`, `redis`, `@upstash/redis` | Horizontal (Redis Cluster) | Strong (single node); eventual (cluster) | All regions | Low-Medium | **Hot cache + vector search on small datasets; real-time recs** |

### 1.2 Caching Providers

| Provider | Deployment | Features | SDK | Scalability | Consistency | Regional | Ops Complexity | Best For |
|----------|-----------|----------|-----|-------------|-------------|----------|----------------|----------|
| **Redis** | ElastiCache, Memorystore, Azure Cache for Redis, Upstash, Redis Cloud | Data structures, TTL, pub/sub, Lua scripts, RedisVL vector search, RedisJSON | `ioredis`, `redis`, `@upstash/redis` | Horizontal (Cluster) | Strong (single); eventual (cluster) | Global | Low-Medium | Session, API keys, quotas, rate limits, hot catalog |
| **Memcached** | Self-hosted, AWS ElastiCache (Memcached) | Simple K/V, TTL, multi-get, LRU eviction | `memjs`, `node-memcached` | Horizontal (sharding client-side) | Strong (per node) | All regions | Low | Simple key-value cache, no data-structure needs |
| **CDN** | CloudFront, Cloudflare, Fastly | Edge static asset caching, invalidation, signed URLs, image optimization | SDKs per provider | Global edge | Eventual (propagation delay) | Global edge PoPs | Low | Static assets (images, JS, CSS, product thumbnails) |
| **Edge caching** | Cloudflare Workers/KV, Vercel Edge, AWS Lambda@Edge | Edge compute + KV/DB, edge caching rules, ISR | Provider SDKs | Edge-scale | Eventual | Global edge | Low-Medium | Personalized edge responses, A/B, geo-blocking |

### 1.3 Primary Database (Product Catalog, Users, API Keys, Quotas, Usage)

| Provider | Deployment | Features | SDK | Scalability | Consistency | Regional | Ops Complexity | Best For |
|----------|-----------|----------|-----|-------------|-------------|----------|----------------|----------|
| **PostgreSQL 16** | AWS RDS, Google Cloud SQL, Azure DB for PostgreSQL, Supabase, Neon, Crunchy Bridge | ACID, JSONB, pgvector, RLS, partitioning, logical replication, change data capture (Debezium/native) | `pg`, `drizzle`, `prisma`, `sequelize`, TypeORM | Vertical + read replicas; logical sharding (Citus) | Strong (ACID) | Global | Low-Medium | **Product catalog, users, API keys, quotas; relational + vector combined** |
| **MongoDB Atlas** | Fully managed | Document model, aggregation, vector search (Atlas Vector Search), sharding, change streams | Official MongoDB Node driver | Horizontal sharding | Tunable (read concern) | Global | Low | Flexible catalog schema; document-heavy data |
| **MySQL / PlanetScale** | PlanetScale (Vitess-based), AWS RDS, Cloud SQL | SQL, sharding via Vitess, branching (PlanetScale), no foreign keys (PlanetScale) | `mysql2`, Prisma, Drizzle | Horizontal (Vitess sharding) | Strong per shard | Global | Medium (PlanetScale simplifies) | High-write catalog, MySQL ecosystem shops |
| **DynamoDB** | AWS managed | K/V + document, single-digit ms, TTL, streams, global tables, DAX cache | AWS SDK v3 (`@aws-sdk/client-dynamodb`) | Virtually unlimited (partitioned) | Eventual or strong (consistent reads) | AWS regions | Low (AWS-only) | User sessions, usage tracking, high-write event logging |

### 1.4 Embedding Model Providers

| Provider | Model | Dimensions | Context | Price (approx, per 1M tokens) | Latency | Quality (MTEB) | Notes |
|----------|-------|-----------|---------|-------------------------------|---------|----------------|-------|
| **OpenAI** | text-embedding-3-small | 1536 (configurable 256/512/1024) | 8192 | ~$0.020 | Low | High | Best price/performance; Matryoshka truncation |
| OpenAI | text-embedding-3-large | 3072 (configurable) | 8192 | ~$0.130 | Low-Med | Highest | Best quality, higher cost |
| **Cohere** | embed-v3 / embed-v3-light | 1024 / 384 | 512 | ~$0.10 / ~$0.01 | Low | High | English+multilingual; search/query variants |
| **Google** | text-embedding-004 (Gecko) | 768 | 768 | ~$0.0005 (free tier) | Low | Good | Vertex AI; strong multilingual |
| **Voyage AI** | voyage-3 / voyage-3-lite | 1024 / 512 | 4096 | ~$0.03 / ~$0.015 | Low | Very High | Domain-specific (code, legal, finance) |
| **BGE** (local) | BGE-M3 / BGE-base / BGE-small | 1024 / 768 / 384 | 8192 | Free (self-hosted) | Depends on GPU/CPU | High (M3) | Self-hosted; data privacy; no API cost |

**Recommendation:** Start with **OpenAI text-embedding-3-small** (1536 dims, cheap, strong quality, Matryoshka allows truncation to 512/256 for smaller index footprint). Evaluate Voyage AI or BGE-M3 if domain-specific quality or data privacy matters.

---

## 1.5 Vector Search Indexes — When to Use Each

| Index Type | Algorithm | Best For | Trade-offs | Providers |
|------------|-----------|----------|------------|-----------|
| **HNSW** | Hierarchical Navigable Small World | General-purpose approximate nearest neighbor; low latency, high recall | Higher memory usage; build time slower | pgvector, Qdrant, Milvus, Weaviate, Pinecone, RedisVL |
| **IVFFlat** | Inverted File Index (flat) | Large datasets where memory is constrained; faster build than HNSW | Lower recall than HNSW; needs training; centroid tuning | pgvector, Milvus, Pinecone (pods) |
| **IVFPQ** | IVF + Product Quantization | Very large datasets; compressed vectors for lower memory/disk | Lossy (lower recall); longer build; needs training | Milvus, Qdrant, Pinecone |
| **LSH** | Locality Sensitive Hashing | Ultra-fast approximate search; low memory | Lower recall; parameter sensitive | Milvus, Redis |
| **Annoy** | Approximate Nearest Neighbors Oh Yeah | Read-only or append-only static indexes; memory-mapped | No dynamic updates well; single-node | Legacy/spicialized |
| **Flat / Exact** | Brute-force exhaustive | Tiny datasets (<100k vectors) where 100% recall required | O(N) scan; slow at scale | pgvector (exact), all (exact mode) |

**pgvector-specific guidance:**
- Use **HNSW** (`CREATE INDEX ... USING hnsw` with `vector_l2_ops`, `vector_cosine_ops`, or `vector_ip_ops`) for production recommendation search where recall > exactness matters.
- Use **IVFFlat** when you have millions of vectors and HNSW memory is prohibitive; you must run `ANALYZE` after loading to train centroids, and re-train periodically as data distribution drifts.
- Use **exact** (no index / `ORDER BY embedding <-> query LIMIT`) for small catalogs or when 100% recall is required.
- pgvector supports `cosine`, `l2` (euclidean), and `ip` (inner product) distance. For normalized embeddings, cosine == inner product. Use `vector_cosine_ops` for text-embedding-3-small output.

---

## 2. Recommended Stack

### Primary Stack (Recommended for Production)

| Layer | Technology | Deployment | Rationale |
|-------|-----------|-----------|-----------|
| Vector DB + Catalog DB | **PostgreSQL 16 + pgvector** | **Neon** (serverless Postgres, branching, autoscaling) or **AWS RDS / Google Cloud SQL** | Single source of truth for catalog + vectors; transactional consistency between product metadata and embeddings; RLS for multi-tenancy; hybrid full-text + vector search in one SQL query; standard Postgres tooling. |
| Cache | **Redis** | **Upstash** (serverless REST Redis) or **Redis Cloud / ElastiCache** | Session store, API key validation, quota/rate-limit counters, hot product catalog cache, pub/sub for cache invalidation. |
| Edge / CDN | **Cloudflare** (Workers + KV + R2 + Frontend) | Cloudflare edge | Static asset caching, edge compute for personalization/geo rules, image optimization, DDoS protection. |
| Embeddings | **OpenAI text-embedding-3-small** | API (1536 dims) | Best price/quality; Matryoshka truncation to 512 dims reduces index size 3x with minimal recall loss. |
| Embedding fallback / local | **BGE-M3** | Self-hosted (CPU/GPU) | Data privacy option; no per-call cost for high-volume re-embedding. |

### Alternative Stacks

**Alternative A — Dedicated Vector Infra at Scale:**
- Vector: Pinecone (serverless) or Qdrant (self-hosted)
- Catalog: PostgreSQL (separate from vector)
- Cache: Redis
- Justification: When vector count exceeds ~10-50M or when you need dedicated vector search team isolation. Accepts eventual consistency between catalog and vector DB (sync via CDC/webhooks).

**Alternative B — Document-First Catalog:**
- Catalog + Vector: MongoDB Atlas (Atlas Vector Search)
- Cache: Redis
- Justification: When catalog schema is highly polymorphic (many product types with different attributes) and you want vector search inside the document DB.

---

## 3. Schema Designs (SQL DDL) for Multi-Tenant Product Catalog

The following DDL targets **PostgreSQL 16 + pgvector**. It demonstrates row-level security (RLS), tenant isolation, embeddings, and catalog versioning.

```sql
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- -------------------------------------------------------------------
-- Tenants
-- -------------------------------------------------------------------
CREATE TABLE tenants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    slug            TEXT UNIQUE NOT NULL,
    plan            TEXT NOT NULL DEFAULT 'free', -- free, pro, enterprise
    embedding_dim   INT NOT NULL DEFAULT 1536,    -- per-tenant embedding dimension
    distance_fn     TEXT NOT NULL DEFAULT 'cosine', -- cosine, l2, ip
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------------
-- Product categories (per tenant)
-- -------------------------------------------------------------------
CREATE TABLE categories (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    slug        TEXT NOT NULL,
    parent_id   UUID REFERENCES categories(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, slug)
);

-- -------------------------------------------------------------------
-- Products (multi-tenant catalog)
-- -------------------------------------------------------------------
CREATE TABLE products (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    category_id         UUID REFERENCES categories(id) ON DELETE SET NULL,
    sku                 TEXT NOT NULL,
    name                TEXT NOT NULL,
    description         TEXT,
    short_description   TEXT,
    price_cents         BIGINT NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'USD',
    stock_quantity      INT NOT NULL DEFAULT 0,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    is_featured         BOOLEAN NOT NULL DEFAULT false,
    brand               TEXT,
    tags                TEXT[] DEFAULT '{}',           -- Postgres array for tag filtering
    attributes          JSONB DEFAULT '{}',            -- flexible product attributes
    weight_grams        INT,
    dimensions_cm       JSONB,                         -- {length, width, height}
    -- Embedding columns
    embedding           vector(1536),                  -- match tenant.embedding_dim
    embedding_model     TEXT NOT NULL DEFAULT 'text-embedding-3-small',
    embedding_version   INT NOT NULL DEFAULT 1,
    embedded_at         TIMESTAMPTZ,
    -- Timestamps
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at          TIMESTAMPTZ,                   -- soft delete
    -- Constraints
    CONSTRAINT products_sku_unique_per_tenant UNIQUE (tenant_id, sku),
    CONSTRAINT products_embedding_dim_check CHECK (
        embedding IS NULL OR vector_dims(embedding) = (SELECT embedding_dim FROM tenants WHERE tenants.id = products.tenant_id)
    )
);

-- -------------------------------------------------------------------
-- Product variants (size, color, etc.)
-- -------------------------------------------------------------------
CREATE TABLE product_variants (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id    UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    sku           TEXT NOT NULL,
    name          TEXT NOT NULL,          -- e.g., "Large - Red"
    price_cents   BIGINT,
    stock_quantity INT NOT NULL DEFAULT 0,
    attributes    JSONB DEFAULT '{}',     -- {size: "L", color: "red"}
    is_active     BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (product_id, sku)
);

-- -------------------------------------------------------------------
-- Users (multi-tenant)
-- -------------------------------------------------------------------
CREATE TABLE users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    email       TEXT NOT NULL,
    name        TEXT,
    role        TEXT NOT NULL DEFAULT 'customer', -- customer, admin, owner
    is_active   BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, email)
);

-- -------------------------------------------------------------------
-- API Keys (per tenant, for platform API access)
-- -------------------------------------------------------------------
CREATE TABLE api_keys (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    key_prefix    TEXT NOT NULL,            -- first 8 chars for lookup
    key_hash      TEXT NOT NULL,            -- bcrypt/argon2 hash of full key
    scopes        TEXT[] DEFAULT '{}',      -- e.g., {catalog:read, recommendations:write}
    rate_limit    INT NOT NULL DEFAULT 100, -- requests per minute
    quota_daily   BIGINT NOT NULL DEFAULT 10000,
    quota_used    BIGINT NOT NULL DEFAULT 0,
    expires_at    TIMESTAMPTZ,
    last_used_at  TIMESTAMPTZ,
    is_active     BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------------
-- Usage / quota events (append-only, high write)
-- -------------------------------------------------------------------
CREATE TABLE usage_events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    api_key_id  UUID REFERENCES api_keys(id) ON DELETE SET NULL,
    user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type  TEXT NOT NULL,              -- recommendation_request, embedding_generate, catalog_sync
    endpoint    TEXT,
    cost_cents  BIGINT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------------
-- Indexes
-- -------------------------------------------------------------------

-- Vector index: HNSW with cosine distance (default for text embeddings)
CREATE INDEX idx_products_embedding_hnsw
    ON products
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- Partial index: only active products with embeddings (smaller, faster)
CREATE INDEX idx_products_embedding_active_hnsw
    ON products
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64)
    WHERE is_active = true AND deleted_at IS NULL AND embedding IS NOT NULL;

-- B-tree indexes for structured filtering (combined with vector in hybrid queries)
CREATE INDEX idx_products_tenant_active ON products (tenant_id, is_active) WHERE deleted_at IS NULL;
CREATE INDEX idx_products_tenant_category ON products (tenant_id, category_id);
CREATE INDEX idx_products_tenant_sku ON products (tenant_id, sku);
CREATE INDEX idx_products_tags_gin ON products USING GIN (tags);
CREATE INDEX idx_products_attributes_gin ON products USING GIN (attributes);

-- Full-text search index for hybrid search
CREATE INDEX idx_products_search_fts
    ON products USING GIN (to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, '')));

-- API key lookup index
CREATE INDEX idx_api_keys_prefix_active ON api_keys (key_prefix, is_active);

-- Usage events indexes
CREATE INDEX idx_usage_events_tenant_time ON usage_events (tenant_id, created_at DESC);
CREATE INDEX idx_usage_events_api_key_time ON usage_events (api_key_id, created_at DESC);

-- -------------------------------------------------------------------
-- Row-Level Security (Multi-Tenant Isolation)
-- -------------------------------------------------------------------

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;

-- Tenant-scoped RLS: each tenant can only see its own rows
-- Application sets app.current_tenant_id via SET LOCAL before queries
CREATE POLICY tenant_isolation_products ON products
    USING (tenant_id = current_setting('app.current_tenant_id', true)::UUID);

CREATE POLICY tenant_isolation_categories ON categories
    USING (tenant_id = current_setting('app.current_tenant_id', true)::UUID);

CREATE POLICY tenant_isolation_users ON users
    USING (tenant_id = current_setting('app.current_tenant_id', true)::UUID);

CREATE POLICY tenant_isolation_api_keys ON api_keys
    USING (tenant_id = current_setting('app.current_tenant_id', true)::UUID);

CREATE POLICY tenant_isolation_usage_events ON usage_events
    USING (tenant_id = current_setting('app.current_tenant_id', true)::UUID);

CREATE POLICY tenant_isolation_product_variants ON product_variants
    USING (
        EXISTS (
            SELECT 1 FROM products p
            WHERE p.id = product_variants.product_id
              AND p.tenant_id = current_setting('app.current_tenant_id', true)::UUID
        )
    );

-- Service roles / admins bypass RLS (use with care)
-- ALTER TABLE products FORCE ROW LEVEL SECURITY;  -- if table owner must also be restricted
-- GRANT BYPASSRLS to admin_role;

-- -------------------------------------------------------------------
-- Helper: set tenant context for a transaction/session
-- -------------------------------------------------------------------
-- Usage in application (Node/pg):
--   await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);
--   ... run queries within same transaction ...
--   await client.query("RESET app.current_tenant_id");
```

### Example: Semantic + Structured Recommendation Query

```sql
-- Find similar active products for a tenant, filtered by category & price,
-- combining vector similarity with structured filters in one transactional query
SET LOCAL app.current_tenant_id = '00000000-0000-0000-0000-000000000001';

SELECT
    p.id, p.sku, p.name, p.description, p.price_cents, p.currency,
    p.tags, p.attributes,
    1 - (p.embedding <=> $1::vector) AS cosine_similarity   -- <=> is cosine distance
FROM products p
WHERE p.tenant_id = current_setting('app.current_tenant_id', true)::UUID
  AND p.is_active = true
  AND p.deleted_at IS NULL
  AND p.category_id = $2::UUID
  AND p.price_cents <= $3::BIGINT
  AND p.embedding IS NOT NULL
ORDER BY p.embedding <=> $1::vector
LIMIT 20;
```

### Hybrid Search (RRF) Example — Full-Text + Vector

```sql
-- Reciprocal Rank Fusion (RRF) combining full-text search and vector search
WITH vector_results AS (
    SELECT p.id,
           1.0 / (60 + ROW_NUMBER() OVER (ORDER BY p.embedding <=> $1::vector)) AS vector_rank
    FROM products p
    WHERE p.tenant_id = current_setting('app.current_tenant_id', true)::UUID
      AND p.is_active = true AND p.deleted_at IS NULL
      AND p.embedding IS NOT NULL
    ORDER BY p.embedding <=> $1::vector
    LIMIT 100
),
text_results AS (
    SELECT p.id,
           1.0 / (60 + ROW_NUMBER() OVER (ORDER BY ts_rank_cd(to_tsvector('english', p.name || ' ' || p.description), plainto_tsquery($2)) DESC)) AS text_rank
    FROM products p
    WHERE p.tenant_id = current_setting('app.current_tenant_id', true)::UUID
      AND p.is_active = true AND p.deleted_at IS NULL
      AND to_tsvector('english', p.name || ' ' || p.description) @@ plainto_tsquery($2)
    ORDER BY ts_rank_cd(to_tsvector('english', p.name || ' ' || p.description), plainto_tsquery($2)) DESC
    LIMIT 100
),
combined AS (
    SELECT id, SUM(rank) AS rrf_score
    FROM (
        SELECT id, vector_rank AS rank FROM vector_results
        UNION ALL
        SELECT id, text_rank AS rank FROM text_results
    ) sub
    GROUP BY id
)
SELECT p.id, p.name, p.description, p.price_cents, c.rrf_score
FROM products p
JOIN combined c ON c.id = p.id
ORDER BY c.rrf_score DESC
LIMIT 20;
```

---

## 4. Vector Index Configuration Recommendations

### pgvector (Primary)

| Setting | Recommended Value | Notes |
|---------|-------------------|-------|
| Distance function | `vector_cosine_ops` (for normalized embeddings) | text-embedding-3-small outputs are typically normalized; cosine == inner product |
| HNSW `m` | 16 (default) | Higher = more memory, better recall; 16-32 range |
| HNSW `ef_construction` | 64 | Build-time quality; 64-256 for production |
| HNSW `ef_search` | `SET hnsw.ef_search = 100;` | Query-time; higher = better recall, slower. 40-200 |
| Index type | HNSW for <10M vectors; IVFFlat for >10M with memory pressure | IVFFlat requires `ANALYZE` after bulk load |
| Maintenance | `REINDEX` periodically; `VACUUM ANALYZE` after bulk updates | HNSW doesn't support index-only scans; keep `work_mem` adequate |

**Recall vs. latency tuning:**
- For 95%+ recall: `ef_search = 100-200`, `m = 16-32`
- For speed-critical (<50ms p99): `ef_search = 40`, `m = 16`
- Matryoshka truncation: store 1536-dim full vector, but query with 512-dim truncated version to shrink index 3x

### Qdrant (Alternative)

| Setting | Recommended Value |
|---------|-------------------|
| HNSW `m` | 16 |
| HNSW `ef_construct` | 128 |
| HNSW `full_scan_threshold` | 10000 |
| Quantization | scalar (int8) for 4x memory reduction, ~99% recall; product (PQ) for 10x+ with more loss |
| On-disk payload | true for large payloads; keeps RAM for vectors only |

### Pinecone (Alternative)

| Setting | Recommended Value |
|---------|-------------------|
| Index type | Serverless (auto-scaling) or pod-based (p1.x2+ for production) |
| Distance metric | cosine |
| Metadata indexing | index fields used in filters (category, price range, tenant) |
| Namespaces | one per tenant for logical isolation |

---

## 5. Hybrid Search Implementation Approach

### Architecture

```
┌─────────────┐      ┌──────────────────┐      ┌─────────────┐
│   Client    │────> │  API Layer       │────> │  PostgreSQL │
│  (query)    │      │  (Node/TS)       │      │  + pgvector │
└─────────────┘      └──────────────────┘      └─────────────┘
                                           │
                    ┌──────────────────────┼──────────────────────┐
                    ▼                      ▼                      ▼
              ┌─────────┐            ┌─────────┐            ┌─────────┐
              │Vector   │            │Full-Text│            │Filters  │
              │Search   │            │(tsquery)│            │(SQL)    │
              │(HNSW)   │            │(GIN)    │            │(B-tree) │
              └─────────┘            └─────────┘            └─────────┘
                    │                      │                      │
                    └──────────┬───────────┴───────────┬──────────┘
                               ▼
                        ┌─────────────┐
                        │ RRF Fusion  │  (k=60 constant)
                        └─────────────┘
                               │
                               ▼
                        ┌─────────────┐
                        │ Re-ranking  │  (optional cross-encoder)
                        └─────────────┘
```

### Implementation Steps

1. **Generate query embedding** via OpenAI API (text-embedding-3-small).
2. **Run vector search** (HNSW ANN) against `products.embedding` with tenant filter.
3. **Run full-text search** against `to_tsvector(name || ' ' || description)` with `plainto_tsquery`.
4. **Fuse with RRF** (Reciprocal Rank Fusion): `score = 1/(k + rank_vector) + 1/(k + rank_text)`, k=60.
5. **Apply structured filters** (price, category, stock, tenant) either pre-fusion (filter candidate sets) or post-fusion.
6. **Optional re-ranking** with a cross-encoder (e.g., Cohere Rerank, sentence-transformers cross-encoder) on top 50 results.
7. **Cache results** in Redis with TTL; key = hash of (tenant, query, filters, topK).

### Node/TypeScript Sketch

```ts
import { Pool } from 'pg';
import { OpenAIEmbeddings } from '@langchain/openai';

const pool = new Pool();
const embeddings = new OpenAIEmbeddings({ model: 'text-embedding-3-small' });

export async function hybridSearch({
  tenantId,
  query,
  categoryId,
  maxPriceCents,
  limit = 20,
}: {
  tenantId: string;
  query: string;
  categoryId?: string;
  maxPriceCents?: number;
  limit?: number;
}) {
  const [queryEmbedding] = await embeddings.embedDocuments([query]);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);

    const sql = `
      WITH vector_results AS (
        SELECT p.id,
               1.0 / (60 + ROW_NUMBER() OVER (ORDER BY p.embedding <=> $1::vector)) AS v_rank
        FROM products p
        WHERE p.tenant_id = current_setting('app.current_tenant_id', true)::UUID
          AND p.is_active = true AND p.deleted_at IS NULL
          ${categoryId ? 'AND p.category_id = $2::UUID' : ''}
          ${maxPriceCents != null ? 'AND p.price_cents <= $3::BIGINT' : ''}
          AND p.embedding IS NOT NULL
        ORDER BY p.embedding <=> $1::vector
        LIMIT 100
      ),
      text_results AS (
        SELECT p.id,
               1.0 / (60 + ROW_NUMBER() OVER (ORDER BY ts_rank_cd(to_tsvector('english', p.name || ' ' || p.description), plainto_tsquery($4)) DESC)) AS t_rank
        FROM products p
        WHERE p.tenant_id = current_setting('app.current_tenant_id', true)::UUID
          AND p.is_active = true AND p.deleted_at IS NULL
          ${categoryId ? 'AND p.category_id = $5::UUID' : ''}
          ${maxPriceCents != null ? 'AND p.price_cents <= $6::BIGINT' : ''}
          AND to_tsvector('english', p.name || ' ' || p.description) @@ plainto_tsquery($7)
        ORDER BY ts_rank_cd(...) DESC
        LIMIT 100
      ),
      combined AS (
        SELECT id, SUM(rank) AS rrf_score
        FROM (SELECT id, v_rank AS rank FROM vector_results
              UNION ALL
              SELECT id, t_rank AS rank FROM text_results) s
        GROUP BY id
      )
      SELECT p.id, p.sku, p.name, p.price_cents, c.rrf_score
      FROM products p JOIN combined c ON c.id = p.id
      ORDER BY c.rrf_score DESC
      LIMIT $8;
    `;

    // ... parameter assembly depends on optional filters ...
    const result = await client.query(sql, params);
    await client.query('COMMIT');
    return result.rows;
  } finally {
    await client.query("RESET app.current_tenant_id");
    client.release();
  }
}
```

---

## 6. Cache Invalidation Patterns

### 6.1 What to Cache

| Cache Key Pattern | TTL | Invalidation Trigger |
|-------------------|-----|---------------------|
| `api:key:{prefix}` | 300s | On key rotation/deletion (immediate delete) |
| `quota:{tenantId}:{date}` | 60s | On each usage event (increment + refresh TTL) |
| `product:{productId}` | 3600s | On product update/delete (immediate delete) |
| `catalog:tenant:{tenantId}:{hash}` | 600s | On catalog sync (CDC/webhook) — bulk delete by pattern |
| `session:{sessionId}` | 1800s | On logout (immediate delete) |
| `recs:tenant:{tenantId}:query:{hash}` | 900s | On product embedding change or catalog update |

### 6.2 Invalidation Strategies

**Pattern A — Write-Through with TTL (default):**
- Write to DB and cache simultaneously.
- Rely on TTL as backstop (eventual consistency).
- Best for: recommendations, quotas with small staleness tolerance.

**Pattern B — Cache-Aside with Explicit Invalidation:**
- Read: check cache → miss → read DB → populate cache.
- Write: update DB → delete cache key (not update, to avoid race).
- Best for: product details, API keys where correctness matters.

**Pattern C — Write-Back / Write-Behind (high write volume):**
- Aggregate usage events locally, flush to DB + cache periodically.
- Risk: data loss on crash; use WAL/queue (Kafka/RabbitMQ) for durability.
- Best for: usage analytics, high-frequency counters.

**Pattern D — Pub/Sub Invalidation (distributed services):**
- Service A updates product → publishes `product:updated:{id}` to Redis pub/sub.
- Service B (recommendation service) subscribes → invalidates local cache.
- Best for: microservice architectures with multiple readers.

### 6.3 Redis Implementation Sketch (ioredis)

```ts
import Redis from 'ioredis';
const redis = new Redis(process.env.REDIS_URL);

// Cache-aside with explicit invalidation
export async function getProduct(productId: string) {
  const key = `product:${productId}`;
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached);

  const product = await db.products.findUnique({ where: { id: productId } });
  if (product) {
    await redis.setex(key, 3600, JSON.stringify(product)); // 1hr TTL
  }
  return product;
}

export async function invalidateProduct(productId: string) {
  await redis.del(`product:${productId}`);
  // Also invalidate any tenant-level catalog cache that lists this product
  await redis.del(`catalog:*`); // or use SCAN + pattern match in production
}

// Quota counter with atomic increment + TTL refresh
export async function incrementQuota(tenantId: string, date: string, cost: number) {
  const key = `quota:${tenantId}:${date}`;
  const multi = redis.multi();
  multi.incrby(key, cost);
  multi.expire(key, 86400); // 24h TTL
  const results = await multi.exec();
  return results[0][1]; // new value
}
```

### 6.4 Cache Warming

- Warm hot products (top 100 per tenant) after catalog sync.
- Warm embeddings for newly ingested products before they're searchable.
- Pre-compute recommendation batches during off-peak hours; store in Redis, serve from cache.

---

## 7. Multi-Tenant Isolation Design

### 7.1 Isolation Strategies Compared

| Strategy | Description | Pros | Cons | Best For |
|----------|-------------|------|------|----------|
| **Row-Level Security (RLS)** | Single DB/schema; `tenant_id` column; RLS policies enforce `tenant_id = current_setting(...)` | Simple schema, cross-tenant analytics easy, cheap | One blast radius (misconfigured policy = data leak), noisy neighbors | **Primary recommendation** (pgvector + Postgres) |
| **Separate Schemas** | One database, one schema per tenant (`tenant_a.products`, `tenant_b.products`) | Stronger logical isolation, per-schema permissions | Schema proliferation, migration complexity, connection pooling overhead | Mid-size B2B SaaS |
| **Separate Databases** | One PostgreSQL database per tenant | Strongest isolation, per-tenant backups, per-tenant scaling | Highest ops cost, connection management, licensing | Enterprise, compliance-driven (HIPAA, financial) |
| **Separate Clusters** | Physically separate Postgres clusters per tenant | Maximum isolation, blast-radius containment | Very high cost, complex ops | Highly regulated, multi-region data residency |

### 7.2 Recommended: RLS + Schema-per-Tenant Hybrid

For the product recommendation platform:

1. **Default:** Row-Level Security on shared `products`, `categories`, `users`, `api_keys` tables with `tenant_id`. Application sets `app.current_tenant_id` per request.
2. **Enterprise tier option:** Separate schema per tenant (or separate database) for customers needing data residency or strict isolation.
3. **Vector isolation:** pgvector HNSW index is shared, but RLS ensures tenant A never sees tenant B's vectors. For stricter isolation, use separate Pinecone namespaces or Qdrant collections per tenant.

### 7.3 Tenant Context Middleware (Node/Express)

```ts
import { Request, Response, NextFunction } from 'express';
import { Pool } from 'pg';

const pool = new Pool();

export async function tenantContextMiddleware(
  req: Request, _res: Response, next: NextFunction
) {
  const tenantId = req.headers['x-tenant-id'] as string;
  if (!tenantId) {
    return next(new Error('Missing X-Tenant-Id header'));
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);
    // Attach client to request for downstream use; release after response
    (req as any).dbClient = client;
    (req as any).tenantId = tenantId;
    next();
  } catch (err) {
    client.release();
    next(err);
  }
}

// Release after response completes
export function releaseClientMiddleware(
  req: Request, _res: Response, next: NextFunction
) {
  const client = (req as any).dbClient;
  if (client) {
    client.query('RESET app.current_tenant_id').then(() => client.release());
  }
  next();
}
```

### 7.4 API Key Authentication + Quota Enforcement

```ts
export async function authenticateApiKey(req: Request) {
  const key = req.headers['authorization']?.replace('Bearer ', '');
  if (!key) throw new Error('Missing API key');

  const prefix = key.slice(0, 8);
  const client = (req as any).dbClient;
  const { rows } = await client.query(
    'SELECT * FROM api_keys WHERE key_prefix = $1 AND is_active = true AND (expires_at IS NULL OR expires_at > now())',
    [prefix]
  );
  if (rows.length === 0) throw new Error('Invalid API key');

  const record = rows[0];
  // Verify hash (bcrypt/argon2) ...
  // Increment quota atomically
  const today = new Date().toISOString().slice(0, 10);
  const { rows: quotaRows } = await client.query(
    `UPDATE api_keys SET quota_used = quota_used + 1 WHERE id = $1 RETURNING quota_used, quota_daily`,
    [record.id]
  );
  const usage = quotaRows[0];
  if (usage.quota_used > usage.quota_daily) {
    throw new Error('Daily quota exceeded');
  }

  return { tenantId: record.tenant_id, apiKeyId: record.id };
}
```

---

## 8. Catalog Sync Strategies

| Strategy | Mechanism | Latency | Complexity | Best For |
|----------|-----------|---------|------------|----------|
| **Polling** | Periodically fetch from source (REST/GraphQL) | Minutes to hours | Low | Small catalogs, no source webhook support |
| **Webhooks** | Source pushes `product.created/updated/deleted` events | Near real-time | Medium | Sources with webhook support (Shopify, Stripe, custom) |
| **CDC (Change Data Capture)** | Debezium or native Postgres logical replication reads WAL | Near real-time, guaranteed ordering | Medium-High | Source is PostgreSQL; exactly-once, ordered changes |
| **Dual-Write** | Application writes to source + vector DB/cache simultaneously | Real-time | Low (but risky) | Simple architectures; accept occasional inconsistency |
| **Change Streams** | MongoDB change streams | Real-time | Medium | MongoDB Atlas source |

**Recommended:** CDC via Debezium (if source is Postgres) or webhooks, with a dead-letter queue and idempotent consumers. Embedding generation happens asynchronously after product insert/update; mark product `embedding = NULL` until generation completes, so incomplete embeddings aren't served.

---

## 9. Operational Checklist for Production

- [ ] **Connection pooling:** Use PgBouncer or Neon serverless driver; avoid opening a Postgres connection per serverless invocation.
- [ ] **Vector index maintenance:** Schedule `REINDEX` weekly; monitor HNSW recall with recall@k tests.
- [ ] **Embedding versioning:** Store `embedding_model` + `embedding_version` per product; support re-embedding migration when switching models.
- [ ] **Backups:** Point-in-time recovery (PITR) for Postgres; Redis AOF/RDB; vector index rebuild from source of truth (products table).
- [ ] **Monitoring:** pgvector index size, query latency (p50/p95/p99), recall@k, cache hit rate, quota burn rate, embedding generation failure rate.
- [ ] **Security:** API keys hashed (bcrypt/argon2), RLS enforced, TLS everywhere, IAM roles for cloud resources, secrets in parameter store.
- [ ] **Rate limiting:** Per API key + per tenant + per endpoint using Redis counters.
- [ ] **Disaster recovery:** Multi-region read replicas for Postgres; Redis replica; documented failover runbook.

---

## 10. Summary Decision Matrix

| Decision | Primary Choice | Alternative | Trigger to Switch |
|----------|---------------|-------------|-------------------|
| Vector DB | pgvector (Neon/RDS) | Pinecone serverless | >10M vectors or need dedicated vector team |
| Catalog DB | PostgreSQL 16 | MongoDB Atlas | Polymorphic schema dominates |
| Cache | Redis (Upstash/ElastiCache) | Memcached | Need data structures / pub/sub |
| Edge | Cloudflare Workers + KV | Vercel Edge | Already on Cloudflare / need DDoS |
| Embeddings | OpenAI text-embedding-3-small | Voyage AI / BGE-M3 | Domain-specific quality or data privacy |
| Multi-tenancy | RLS (shared schema) | Separate schema/database | Enterprise compliance / data residency |

---

**End of report.** The recommended stack (PostgreSQL 16 + pgvector on Neon/RDS, Redis caching, Cloudflare edge, OpenAI embeddings) provides transactional consistency between product catalog and semantic search, row-level security for multi-tenancy, and a clear growth path to Pinecone/Qdrant at very large vector scale.
