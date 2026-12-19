"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const catalogService_1 = require("../services/catalogService");
const TenantInputSchema = {
    type: 'object',
    required: ['name', 'slug', 'plan'],
    properties: {
        name: { type: 'string', minLength: 1, maxLength: 255 },
        slug: { type: 'string', minLength: 1, maxLength: 100 },
        plan: { type: 'string', enum: ['free', 'pro', 'enterprise'] },
    },
};
const ProductInputSchema = {
    type: 'object',
    required: ['tenant_id', 'sku', 'name', 'price_cents'],
    properties: {
        tenant_id: { type: 'string', format: 'uuid' },
        category_id: { type: ['string', 'null'], format: 'uuid' },
        sku: { type: 'string', minLength: 1, maxLength: 100 },
        name: { type: 'string', minLength: 1, maxLength: 255 },
        description: { type: ['string', 'null'] },
        short_description: { type: ['string', 'null'] },
        price_cents: { type: 'integer', minimum: 0 },
        currency: { type: 'string', minLength: 3, maxLength: 3 },
        stock_quantity: { type: 'integer', minimum: 0, default: 0 },
        is_active: { type: 'boolean', default: true },
        is_featured: { type: 'boolean', default: false },
        brand: { type: ['string', 'null'] },
        tags: { type: 'array', items: { type: 'string' }, default: [] },
        attributes: { type: 'object', default: {} },
        weight_grams: { type: ['integer', 'null'], minimum: 0 },
        dimensions_cm: { type: 'object' },
    },
};
const ProductUpdateSchema = {
    type: 'object',
    properties: {
        category_id: { type: ['string', 'null'], format: 'uuid' },
        sku: { type: 'string', minLength: 1, maxLength: 100 },
        name: { type: 'string', minLength: 1, maxLength: 255 },
        description: { type: ['string', 'null'] },
        short_description: { type: ['string', 'null'] },
        price_cents: { type: 'integer', minimum: 0 },
        currency: { type: 'string', minLength: 3, maxLength: 3 },
        stock_quantity: { type: 'integer', minimum: 0 },
        is_active: { type: 'boolean' },
        is_featured: { type: 'boolean' },
        brand: { type: ['string', 'null'] },
        tags: { type: 'array', items: { type: 'string' } },
        attributes: { type: 'object' },
        weight_grams: { type: ['integer', 'null'], minimum: 0 },
        dimensions_cm: { type: 'object' },
    },
};
const ApiKeyInputSchema = {
    type: 'object',
    required: ['tenant_id', 'name'],
    properties: {
        tenant_id: { type: 'string', format: 'uuid' },
        name: { type: 'string', minLength: 1, maxLength: 255 },
        scopes: { type: 'array', items: { type: 'string' }, default: [] },
        rate_limit: { type: 'integer', minimum: 0 },
        quota_daily: { type: 'integer', minimum: 0 },
    },
};
const catalogRoutes = async (fastify) => {
    const catalogService = (0, catalogService_1.createCatalogService)({ db: fastify.db, log: fastify.log });
    fastify.post('/tenants', { schema: { body: TenantInputSchema } }, async (req, reply) => {
        const tenant = await catalogService.createTenant(req.body);
        return reply.status(201).send(tenant);
    });
    fastify.get('/tenants', async (_req, reply) => {
        const tenants = await catalogService.listTenants();
        return reply.send(tenants);
    });
    fastify.post('/products', { schema: { body: ProductInputSchema } }, async (req, reply) => {
        const product = await catalogService.createProduct(req.body);
        return reply.status(201).send(product);
    });
    fastify.get('/products', async (req, reply) => {
        const products = await catalogService.listProducts(req.query);
        return reply.send(products);
    });
    fastify.get('/products/:id', async (req, reply) => {
        const product = await catalogService.getProduct(req.params.id);
        if (!product) {
            return reply.status(404).send({
                error: { code: 'NOT_FOUND', message: 'Product not found', statusCode: 404 },
            });
        }
        return reply.send(product);
    });
    fastify.put('/products/:id', { schema: { body: ProductUpdateSchema } }, async (req, reply) => {
        const product = await catalogService.updateProduct(req.params.id, req.body);
        if (!product) {
            return reply.status(404).send({
                error: { code: 'NOT_FOUND', message: 'Product not found', statusCode: 404 },
            });
        }
        return reply.send(product);
    });
    fastify.delete('/products/:id', async (req, reply) => {
        await catalogService.deleteProduct(req.params.id);
        return reply.status(204).send();
    });
    fastify.post('/categories', { schema: { body: TenantInputSchema } }, async (req, reply) => {
        const category = await catalogService.createCategory(req.body);
        return reply.status(201).send(category);
    });
    fastify.post('/api-keys', { schema: { body: ApiKeyInputSchema } }, async (req, reply) => {
        const { apiKey, ...record } = await catalogService.createApiKey(req.body);
        return reply.status(201).send({ ...record, apiKey });
    });
    fastify.get('/api-keys', async (_req, reply) => {
        const keys = await catalogService.listApiKeys();
        return reply.send(keys);
    });
};
exports.default = catalogRoutes;
//# sourceMappingURL=catalog.js.map