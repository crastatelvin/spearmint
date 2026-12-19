"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dbPlugin = void 0;
const fastify_plugin_1 = __importDefault(require("fastify-plugin"));
const pg_1 = require("pg");
exports.dbPlugin = (0, fastify_plugin_1.default)(async function (fastify) {
    const pool = new pg_1.Pool({
        connectionString: process.env.DATABASE_URL,
        host: process.env.PG_HOST,
        port: process.env.PG_PORT ? parseInt(process.env.PG_PORT, 10) : undefined,
        user: process.env.PG_USER,
        password: process.env.PG_PASSWORD,
        database: process.env.PG_DATABASE,
        max: 20,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
    });
    // Verify connection on startup (non-fatal — allows the API to start even if DB is down)
    try {
        await pool.query('SELECT 1');
        fastify.log.info({ host: process.env.PG_HOST, port: process.env.PG_PORT }, 'Database connected');
    }
    catch (err) {
        fastify.log.warn(err, 'Database not available at startup; will retry on request');
    }
    fastify.decorate('db', pool);
    fastify.addHook('onClose', () => pool.end());
});
//# sourceMappingURL=db.js.map