"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const healthService_1 = require("../services/healthService");
const healthRoutes = async (fastify) => {
    const healthService = (0, healthService_1.createHealthService)({
        db: fastify.db,
        redis: fastify.redis,
        log: fastify.log,
    });
    fastify.get('/live', async (_req, reply) => {
        return reply.send(healthService.buildHealthResponse('live'));
    });
    fastify.get('/ready', async (_req, reply) => {
        return reply.send(await healthService.buildHealthResponse('ready'));
    });
};
exports.default = healthRoutes;
//# sourceMappingURL=health.js.map