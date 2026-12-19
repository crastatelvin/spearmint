"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/// <reference types="vitest/globals" />
const vitest_1 = require("vitest");
const catalogService_1 = require("../services/catalogService");
vitest_1.vi.mock('pg');
vitest_1.vi.mock('argon2');
(0, vitest_1.describe)('CatalogService', () => {
    let mockDb;
    let service;
    (0, vitest_1.beforeEach)(() => {
        mockDb = {
            query: vitest_1.vi.fn(),
        };
        service = (0, catalogService_1.createCatalogService)({ db: mockDb, log: console });
    });
    (0, vitest_1.afterEach)(() => {
        vitest_1.vi.clearAllMocks();
    });
    (0, vitest_1.it)('creates a tenant', async () => {
        const mockTenant = { id: 'tenant-1', name: 'Test', slug: 'test', plan: 'free' };
        mockDb.query.mockResolvedValue({ rows: [mockTenant] });
        const result = await service.createTenant({ name: 'Test' });
        (0, vitest_1.expect)(result).toEqual(mockTenant);
        (0, vitest_1.expect)(mockDb.query).toHaveBeenCalledWith(vitest_1.expect.stringContaining('INSERT INTO tenants'), vitest_1.expect.arrayContaining(['Test', 'test', 'free', {}]));
    });
    (0, vitest_1.it)('creates a product', async () => {
        const mockProduct = { id: 'prod-1', name: 'Test Product', sku: 'SKU-1' };
        mockDb.query.mockResolvedValue({ rows: [mockProduct] });
        const result = await service.createProduct({
            tenant_id: 'tenant-1',
            sku: 'SKU-1',
            name: 'Test Product',
            price_cents: 1000,
        });
        (0, vitest_1.expect)(result).toEqual(mockProduct);
        (0, vitest_1.expect)(mockDb.query).toHaveBeenCalledWith(vitest_1.expect.stringContaining('INSERT INTO products'), vitest_1.expect.arrayContaining(['tenant-1', 'SKU-1', 'Test Product', 1000]));
    });
    (0, vitest_1.it)('lists products with filters', async () => {
        const mockProducts = [{ id: 'prod-1', name: 'Test Product' }];
        mockDb.query.mockResolvedValue({ rows: mockProducts });
        const result = await service.listProducts({
            tenant_id: 'tenant-1',
            limit: 10,
        });
        (0, vitest_1.expect)(result).toEqual(mockProducts);
        (0, vitest_1.expect)(mockDb.query).toHaveBeenCalledWith(vitest_1.expect.stringContaining('SELECT p.*'), vitest_1.expect.arrayContaining(['tenant-1', 10, 0]));
    });
    (0, vitest_1.it)('creates an API key with argon2 hash', async () => {
        const mockKey = { id: 'key-1', tenant_id: 'tenant-1', key_prefix: 'sk_live_abcd' };
        mockDb.query.mockResolvedValue({ rows: [mockKey] });
        const result = await service.createApiKey({
            tenant_id: 'tenant-1',
            name: 'Test Key',
        });
        (0, vitest_1.expect)(result).toHaveProperty('apiKey');
        (0, vitest_1.expect)(result.id).toBe('key-1');
        (0, vitest_1.expect)(mockDb.query).toHaveBeenCalledWith(vitest_1.expect.stringContaining('INSERT INTO api_keys'), vitest_1.expect.any(Array));
    });
});
//# sourceMappingURL=catalogService.test.js.map