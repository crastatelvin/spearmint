/// <reference types="vitest/globals" />
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createCatalogService } from '../services/catalogService';
import { Pool } from 'pg';

vi.mock('pg');
vi.mock('argon2');

describe('CatalogService', () => {
  let mockDb: any;
  let service: any;

  beforeEach(() => {
    mockDb = {
      query: vi.fn(),
    };
    service = createCatalogService({ db: mockDb, log: console as any });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('creates a tenant', async () => {
    const mockTenant = { id: 'tenant-1', name: 'Test', slug: 'test', plan: 'free' };
    mockDb.query.mockResolvedValue({ rows: [mockTenant] });

    const result = await service.createTenant({ name: 'Test' });

    expect(result).toEqual(mockTenant);
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO tenants'),
      expect.arrayContaining(['Test', 'test', 'free', {}])
    );
  });

  it('creates a product', async () => {
    const mockProduct = { id: 'prod-1', name: 'Test Product', sku: 'SKU-1' };
    mockDb.query.mockResolvedValue({ rows: [mockProduct] });

    const result = await service.createProduct({
      tenant_id: 'tenant-1',
      sku: 'SKU-1',
      name: 'Test Product',
      price_cents: 1000,
    });

    expect(result).toEqual(mockProduct);
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO products'),
      expect.arrayContaining(['tenant-1', 'SKU-1', 'Test Product', 1000])
    );
  });

  it('lists products with filters', async () => {
    const mockProducts = [{ id: 'prod-1', name: 'Test Product' }];
    mockDb.query.mockResolvedValue({ rows: mockProducts });

    const result = await service.listProducts({
      tenant_id: 'tenant-1',
      limit: 10,
    });

    expect(result).toEqual(mockProducts);
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('SELECT p.*'),
      expect.arrayContaining(['tenant-1', 10, 0])
    );
  });

  it('creates an API key with argon2 hash', async () => {
    const mockKey = { id: 'key-1', tenant_id: 'tenant-1', key_prefix: 'sk_live_abcd' };
    mockDb.query.mockResolvedValue({ rows: [mockKey] });

    const result = await service.createApiKey({
      tenant_id: 'tenant-1',
      name: 'Test Key',
    });

    expect(result).toHaveProperty('apiKey');
    expect(result.id).toBe('key-1');
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO api_keys'),
      expect.any(Array)
    );
  });
});
