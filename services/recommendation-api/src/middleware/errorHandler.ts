import { FastifyRequest, FastifyReply } from 'fastify';

export function errorHandler(
  error: any,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const log = request.log;
  const routePath = (request as any).routeOptions?.url ?? request.url;

  // Standardized error response
  const statusCode = error.statusCode ?? 500;
  const code = error.code ?? 'INTERNAL_ERROR';
  const message = error.message ?? 'Internal server error';

  log.error(
    { err: error, statusCode, code, path: routePath, method: request.method },
    'Request error'
  );

  // Don't leak internal details in production
  const response: any = {
    error: {
      code,
      message: process.env.NODE_ENV === 'production' && statusCode === 500 ? 'Internal server error' : message,
      statusCode,
    },
  };

  if (error.retryAfterMs) {
    response.error.retryAfter = Math.ceil(error.retryAfterMs / 1000);
    reply.header('Retry-After', String(Math.ceil(error.retryAfterMs / 1000)));
  }

  return reply.status(statusCode).send(response);
}
