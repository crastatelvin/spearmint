"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const dotenv_1 = require("dotenv");
(0, dotenv_1.config)();
exports.env = {
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    PORT: parseInt(process.env.PORT ?? '3000', 10),
    HOST: process.env.HOST ?? '0.0.0.0',
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'info',
    // LLM
    GROQ_API_KEY: process.env.GROQ_API_KEY ?? '',
    OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? '',
    TOGETHER_API_KEY: process.env.TOGETHER_API_KEY ?? '',
    // Embeddings
    EMBEDDING_PROVIDER: process.env.EMBEDDING_PROVIDER ?? 'openai',
    EMBEDDING_MODEL: process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small',
    EMBEDDING_DIM: parseInt(process.env.EMBEDDING_DIM ?? '1536', 10),
    // Database
    DATABASE_URL: process.env.DATABASE_URL ?? '',
    PG_HOST: process.env.PG_HOST ?? 'localhost',
    PG_PORT: parseInt(process.env.PG_PORT ?? '5432', 10),
    PG_USER: process.env.PG_USER ?? 'spearmint',
    PG_PASSWORD: process.env.PG_PASSWORD ?? 'password',
    PG_DATABASE: process.env.PG_DATABASE ?? 'spearmint',
    // Redis
    REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
    // Auth
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY ?? '',
    CLERK_PUBLISHABLE_KEY: process.env.CLERK_PUBLISHABLE_KEY ?? '',
    JWT_ISSUER: process.env.JWT_ISSUER ?? 'recommendation-api',
    JWT_AUDIENCE: process.env.JWT_AUDIENCE ?? 'recommendation-api-clients',
    // Stripe
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? '',
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET ?? '',
    STRIPE_PRICE_ID_PRO: process.env.STRIPE_PRICE_ID_PRO ?? '',
    // Observability
    SENTRY_DSN: process.env.SENTRY_DSN ?? '',
    SENTRY_RELEASE: process.env.SENTRY_RELEASE ?? '1.0.0',
    DATADOG_API_KEY: process.env.DATADOG_API_KEY ?? '',
    DATADOG_APP_KEY: process.env.DATADOG_APP_KEY ?? '',
    // Feature flags
    ENABLE_SEMANTIC_CACHE: process.env.ENABLE_SEMANTIC_CACHE !== 'false',
    ENABLE_RATE_LIMITING: process.env.ENABLE_RATE_LIMITING !== 'false',
    ENABLE_CIRCUIT_BREAKER: process.env.ENABLE_CIRCUIT_BREAKER !== 'false',
};
//# sourceMappingURL=config.js.map