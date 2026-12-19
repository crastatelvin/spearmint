"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createHealthService = createHealthService;
function createHealthService(deps) {
    const { db, redis, log } = deps;
    return {
        async buildHealthResponse(mode) {
            const checks = {};
            let overall = 'up';
            const dbStart = Date.now();
            try {
                await db.query('SELECT 1');
                checks.database = { status: 'up', latencyMs: Date.now() - dbStart };
            }
            catch (err) {
                checks.database = { status: 'down', error: err.message };
                overall = 'down';
            }
            if (mode === 'ready') {
                const redisStart = Date.now();
                try {
                    await redis.ping();
                    checks.redis = { status: 'up', latencyMs: Date.now() - redisStart };
                }
                catch (err) {
                    checks.redis = { status: 'down', error: err.message };
                    overall = 'down';
                }
            }
            return {
                status: overall,
                mode,
                timestamp: new Date().toISOString(),
                service: 'recommendation-api',
                version: '1.0.0',
                checks,
            };
        },
    };
}
//# sourceMappingURL=healthService.js.map