import { FastifyPluginAsync } from 'fastify';
import { createEmbeddingService } from '../services/embeddingService';

const EmbeddingRequestSchema = {
  type: 'object',
  required: ['product_id'],
  properties: {
    product_id: { type: 'string', format: 'uuid' },
    force: { type: 'boolean', default: false },
  },
};

const EmbeddingBatchRequestSchema = {
  type: 'object',
  required: ['product_ids'],
  properties: {
    product_ids: {
      type: 'array',
      items: { type: 'string', format: 'uuid' },
    },
    force: { type: 'boolean', default: false },
  },
};

const embeddingsRoutes: FastifyPluginAsync = async (fastify) => {
  const embeddingService = createEmbeddingService({
    db: fastify.db,
    redis: fastify.redis,
    log: fastify.log,
  });

  fastify.post(
    '/generate',
    { schema: { body: EmbeddingRequestSchema } },
    async (req, reply) => {
      const { product_id, force } = req.body as { product_id: string; force?: boolean };
      const result = await embeddingService.generateEmbedding(product_id, force);
      return reply.send(result);
    }
  );

  fastify.post(
    '/generate-batch',
    {
      schema: {
        body: EmbeddingBatchRequestSchema,
      },
    },
    async (req, reply) => {
      const { product_ids, force } = req.body as { product_ids: string[]; force?: boolean };
      const results = await embeddingService.generateBatch(product_ids, force);
      return reply.send(results);
    }
  );
};

export default embeddingsRoutes;
