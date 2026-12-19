import fastify from 'fastify';
import { env } from './config';
import { sentryPlugin } from './plugins/sentry';
import { dbPlugin } from './plugins/db';
import { redisPlugin } from './plugins/redis';
import { authPlugin } from './plugins/auth';
import rateLimitPlugin from './plugins/rateLimit';
import recommendRoutes from './routes/recommend';
import catalogRoutes from './routes/catalog';
import embeddingsRoutes from './routes/embeddings';
import healthRoutes from './routes/health';
import { errorHandler } from './middleware/errorHandler';
import { tenantContext } from './middleware/tenantContext';
import { createProviders, LLMGateway, ProviderName } from '@spearmint/llm-gateway';

const loggerConfig = {
  level: process.env.LOG_LEVEL ?? 'info',
  transport:
    process.env.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
  redact: [
    'password',
    'apiKey',
    'secret',
    'token',
    'authorization',
    'stripeKey',
    'clerkSecretKey',
  ],
  base: {
    service: 'recommendation-api',
    env: process.env.NODE_ENV,
  },
};

export function buildApp() {
  const app = fastify({
    logger: loggerConfig,
    requestTimeout: 15_000,
    bodyLimit: 2_000_000,
  });

  app.register(sentryPlugin);
  app.register(dbPlugin);
  app.register(redisPlugin);
  app.register(authPlugin);
  app.register(rateLimitPlugin, { capacity: 30, refillRate: 0.5 });

  app.addHook('onRequest', tenantContext);
  app.setErrorHandler(errorHandler);

  // Initialize LLM gateway after plugins are registered
  app.ready(async () => {
    const providerOrder: ProviderName[] = ['groq', 'openai', 'together'];
    const providers = createProviders(providerOrder, {
      groq: { apiKey: env.GROQ_API_KEY },
      openai: { apiKey: env.OPENAI_API_KEY },
      together: { apiKey: env.TOGETHER_API_KEY },
    });
    const gateway = new LLMGateway({ providers });
    (globalThis as any).gateway = gateway;
    app.log.info({ providers: Object.keys(providers) }, 'LLM Gateway initialized');
  });

  app.register(healthRoutes, { prefix: '/health' });
  app.register(recommendRoutes, { prefix: '/v1' });
  app.register(catalogRoutes, { prefix: '/v1/catalog' });
  app.register(embeddingsRoutes, { prefix: '/v1/embeddings' });

  return app;
}

if (require.main === module) {
  const app = buildApp();
  const port = env.PORT;
  const host = env.HOST;

  app.listen({ port, host }, (err, address) => {
    if (err) {
      app.log.error(err, 'Failed to start server');
      process.exit(1);
    }
    app.log.info({ address, port, env: env.NODE_ENV }, 'Server started');
  });
}
