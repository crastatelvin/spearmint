"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const embeddingService_1 = require("../services/embeddingService");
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
const embeddingsRoutes = async (fastify) => {
    const embeddingService = (0, embeddingService_1.createEmbeddingService)({
        db: fastify.db,
        redis: fastify.redis,
        log: fastify.log,
    });
    fastify.post('/generate', { schema: { body: EmbeddingRequestSchema } }, async (req, reply) => {
        const { product_id, force } = req.body;
        const result = await embeddingService.generateEmbedding(product_id, force);
        return reply.send(result);
    });
    fastify.post('/generate-batch', {
        schema: {
            body: EmbeddingBatchRequestSchema,
        },
    }, async (req, reply) => {
        const { product_ids, force } = req.body;
        const results = await embeddingService.generateBatch(product_ids, force);
        return reply.send(results);
    });
};
exports.default = embeddingsRoutes;
//# sourceMappingURL=embeddings.js.map