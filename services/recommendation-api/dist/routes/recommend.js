"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const recommendService_1 = require("../services/recommendService");
const RecommendRequestBodySchema = {
    type: 'object',
    required: ['query'],
    properties: {
        query: { type: 'string', minLength: 1, maxLength: 500 },
        tenantId: { type: 'string', format: 'uuid' },
        categoryId: { type: 'string', format: 'uuid' },
        maxPriceCents: { type: 'integer', minimum: 0 },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
        provider: { type: 'string', enum: ['groq', 'openai', 'together'] },
    },
};
const recommendRoutes = async (fastify) => {
    const recommendService = (0, recommendService_1.createRecommendService)({
        db: fastify.db,
        redis: fastify.redis,
        gateway: globalThis.gateway, // will be set at startup
        log: fastify.log,
    });
    fastify.post('/recommend', {
        schema: {
            body: RecommendRequestBodySchema,
        },
    }, async (req, reply) => {
        const auth = req.auth;
        if (!auth) {
            return reply.status(401).send({
                error: {
                    code: 'UNAUTHORIZED',
                    message: 'Authentication required',
                    statusCode: 401,
                },
            });
        }
        const body = req.body;
        const tenantId = body.tenantId ?? auth.tenantId;
        if (!tenantId) {
            return reply.status(400).send({
                error: {
                    code: 'VALIDATION_ERROR',
                    message: 'tenantId is required',
                    statusCode: 400,
                },
            });
        }
        if (auth.tenantId && auth.tenantId !== tenantId && !auth.scopes.includes('recommendations:write')) {
            return reply.status(403).send({
                error: {
                    code: 'FORBIDDEN',
                    message: 'Cannot access recommendations for another tenant',
                    statusCode: 403,
                },
            });
        }
        const result = await recommendService.recommend({
            query: body.query,
            tenantId,
            categoryId: body.categoryId,
            maxPriceCents: body.maxPriceCents,
            limit: body.limit ?? 10,
            provider: body.provider,
            userId: auth.userId,
            apiKeyId: auth.apiKeyId,
        });
        return reply.send(result);
    });
};
exports.default = recommendRoutes;
//# sourceMappingURL=recommend.js.map