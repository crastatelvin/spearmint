import { FastifyPluginAsync } from 'fastify';
import { HealthResponseSchema } from '@spearmint/shared';
import { createHealthService } from '../services/healthService';

const healthRoutes: FastifyPluginAsync = async (fastify) => {
  const healthService = createHealthService({
    db: fastify.db,
    redis: fastify.redis,
    log: fastify.log,
  });

  fastify.get(
    '/live',
    async (_req, reply) => {
      return reply.send(healthService.buildHealthResponse('live'));
    }
  );

  fastify.get(
    '/ready',
    async (_req, reply) => {
      return reply.send(await healthService.buildHealthResponse('ready'));
    }
  );
};

export default healthRoutes;
