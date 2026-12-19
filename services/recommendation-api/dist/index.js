"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildApp = buildApp;
const fastify_1 = __importDefault(require("fastify"));
const config_1 = require("./config");
const sentry_1 = require("./plugins/sentry");
const db_1 = require("./plugins/db");
const redis_1 = require("./plugins/redis");
const auth_1 = require("./plugins/auth");
const rateLimit_1 = __importDefault(require("./plugins/rateLimit"));
const recommend_1 = __importDefault(require("./routes/recommend"));
const catalog_1 = __importDefault(require("./routes/catalog"));
const embeddings_1 = __importDefault(require("./routes/embeddings"));
const health_1 = __importDefault(require("./routes/health"));
const errorHandler_1 = require("./middleware/errorHandler");
const tenantContext_1 = require("./middleware/tenantContext");
const llm_gateway_1 = require("@spearmint/llm-gateway");
const loggerConfig = {
    level: process.env.LOG_LEVEL ?? 'info',
    transport: process.env.NODE_ENV === 'development'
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
function buildApp() {
    const app = (0, fastify_1.default)({
        logger: loggerConfig,
        requestTimeout: 15_000,
        bodyLimit: 2_000_000,
    });
    app.register(sentry_1.sentryPlugin);
    app.register(db_1.dbPlugin);
    app.register(redis_1.redisPlugin);
    app.register(auth_1.authPlugin);
    app.register(rateLimit_1.default, { capacity: 30, refillRate: 0.5 });
    app.addHook('onRequest', tenantContext_1.tenantContext);
    app.setErrorHandler(errorHandler_1.errorHandler);
    // Initialize LLM gateway after plugins are registered
    app.ready(async () => {
        const providerOrder = ['groq', 'openai', 'together'];
        const providers = (0, llm_gateway_1.createProviders)(providerOrder, {
            groq: { apiKey: config_1.env.GROQ_API_KEY },
            openai: { apiKey: config_1.env.OPENAI_API_KEY },
            together: { apiKey: config_1.env.TOGETHER_API_KEY },
        });
        const gateway = new llm_gateway_1.LLMGateway({ providers });
        globalThis.gateway = gateway;
        app.log.info({ providers: Object.keys(providers) }, 'LLM Gateway initialized');
    });
    app.register(health_1.default, { prefix: '/health' });
    app.register(recommend_1.default, { prefix: '/v1' });
    app.register(catalog_1.default, { prefix: '/v1/catalog' });
    app.register(embeddings_1.default, { prefix: '/v1/embeddings' });
    return app;
}
if (require.main === module) {
    const app = buildApp();
    const port = config_1.env.PORT;
    const host = config_1.env.HOST;
    app.listen({ port, host }, (err, address) => {
        if (err) {
            app.log.error(err, 'Failed to start server');
            process.exit(1);
        }
        app.log.info({ address, port, env: config_1.env.NODE_ENV }, 'Server started');
    });
}
//# sourceMappingURL=index.js.map