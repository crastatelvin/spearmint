import fp from 'fastify-plugin';
import * as Sentry from '@sentry/node';

export const sentryPlugin = fp(async function (fastify) {
  if (process.env.SENTRY_DSN) {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV ?? 'development',
      release: process.env.SENTRY_RELEASE ?? '1.0.0',
      tracesSampleRate: 0.1,
      beforeSend(event) {
        if (event.request?.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
        }
        return event;
      },
    });
  }

  fastify.decorate('sentry', Sentry);
  fastify.addHook('onRequest', async (req) => {
    console.log('[SENTRY] onRequest start', Date.now());
    const routePath = (req as any).routeOptions?.url ?? req.url;
    Sentry.setTag('route', routePath);
    const user = (req as any).clerkUser ?? (req as any).apiKey;
    if (user?.userId) Sentry.setUser({ id: user.userId });
    else if (user?.tenantId) Sentry.setUser({ id: `tenant:${user.tenantId}` });
    console.log('[SENTRY] onRequest end', Date.now());
  });
  fastify.addHook('onError', (req, reply, error) => {
    const routePath = (req as any).routeOptions?.url ?? req.url;
    Sentry.captureException(error, {
      contexts: {
        request: {
          method: req.method,
          url: routePath,
          query: req.query,
        },
      },
    });
  });
});
