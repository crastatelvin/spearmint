"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLAN_CONFIGS = void 0;
exports.PLAN_CONFIGS = {
    free: {
        rateLimitRpm: 30,
        quotaDaily: 100,
        maxRequestCostCents: 5,
        embeddingDim: 1536,
    },
    pro: {
        rateLimitRpm: 300,
        quotaDaily: 5000,
        maxRequestCostCents: 50,
        embeddingDim: 1536,
    },
    enterprise: {
        rateLimitRpm: 5000,
        quotaDaily: 100000,
        maxRequestCostCents: 500,
        embeddingDim: 1536,
    },
};
//# sourceMappingURL=types.js.map