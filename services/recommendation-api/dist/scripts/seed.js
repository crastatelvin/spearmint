"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pg_1 = require("pg");
const ioredis_1 = __importDefault(require("ioredis"));
const catalogService_1 = require("../services/catalogService");
const pool = new pg_1.Pool({
    connectionString: process.env.DATABASE_URL,
    host: process.env.PG_HOST,
    port: process.env.PG_PORT ? parseInt(process.env.PG_PORT, 10) : undefined,
    user: process.env.PG_USER,
    password: process.env.PG_PASSWORD,
    database: process.env.PG_DATABASE,
});
const redis = new ioredis_1.default(process.env.REDIS_URL ?? 'redis://localhost:6379');
async function seed() {
    console.log('Seeding database...');
    const catalogService = (0, catalogService_1.createCatalogService)({ db: pool, log: console });
    // Create demo tenant
    const tenant = await catalogService.createTenant({
        name: 'Demo Store',
        slug: 'demo-store',
        plan: 'pro',
    });
    console.log('Created tenant:', tenant.id);
    // Create categories
    const electronics = await catalogService.createCategory({
        tenant_id: tenant.id,
        name: 'Electronics',
        slug: 'electronics',
        description: 'Electronic devices and accessories',
    });
    const clothing = await catalogService.createCategory({
        tenant_id: tenant.id,
        name: 'Clothing',
        slug: 'clothing',
        description: 'Apparel and fashion',
    });
    console.log('Created categories:', electronics.id, clothing.id);
    // Create products
    const products = [
        {
            tenant_id: tenant.id,
            category_id: electronics.id,
            sku: 'SKU-001',
            name: 'Wireless Headphones',
            description: 'Premium noise-cancelling wireless headphones with 30-hour battery life',
            short_description: 'Noise-cancelling wireless headphones',
            price_cents: 29999,
            currency: 'USD',
            stock_quantity: 50,
            is_active: true,
            is_featured: true,
            brand: 'SoundMax',
            tags: ['audio', 'wireless', 'noise-cancelling'],
            attributes: { color: 'black', connectivity: 'bluetooth 5.0', battery_hours: 30 },
        },
        {
            tenant_id: tenant.id,
            category_id: electronics.id,
            sku: 'SKU-002',
            name: 'Mechanical Keyboard',
            description: 'RGB backlit mechanical keyboard with hot-swappable switches',
            short_description: 'RGB mechanical keyboard',
            price_cents: 14999,
            currency: 'USD',
            stock_quantity: 30,
            is_active: true,
            is_featured: true,
            brand: 'KeyCraft',
            tags: ['keyboard', 'mechanical', 'rgb', 'gaming'],
            attributes: { switch_type: 'gateron red', layout: 'tkl', backlight: 'rgb' },
        },
        {
            tenant_id: tenant.id,
            category_id: electronics.id,
            sku: 'SKU-003',
            name: 'USB-C Hub',
            description: '7-in-1 USB-C hub with HDMI, USB-A, SD card reader, and PD charging',
            short_description: '7-in-1 USB-C hub',
            price_cents: 4999,
            currency: 'USD',
            stock_quantity: 100,
            is_active: true,
            is_featured: false,
            brand: 'PortHub',
            tags: ['usb-c', 'hub', 'adapter', 'travel'],
            attributes: { ports: ['hdmi', 'usb-a 3.0', 'sd', 'pd'], power_delivery_watts: 100 },
        },
        {
            tenant_id: tenant.id,
            category_id: clothing.id,
            sku: 'SKU-004',
            name: 'Organic Cotton T-Shirt',
            description: 'Soft 100% organic cotton t-shirt, pre-shrunk, ethically made',
            short_description: 'Organic cotton t-shirt',
            price_cents: 2999,
            currency: 'USD',
            stock_quantity: 200,
            is_active: true,
            is_featured: false,
            brand: 'EcoWear',
            tags: ['t-shirt', 'organic', 'cotton', 'sustainable'],
            attributes: { material: '100% organic cotton', fit: 'regular', care: 'machine wash' },
        },
        {
            tenant_id: tenant.id,
            category_id: clothing.id,
            sku: 'SKU-005',
            name: 'Waterproof Jacket',
            description: 'Lightweight waterproof breathable jacket with sealed seams',
            short_description: 'Waterproof breathable jacket',
            price_cents: 12999,
            currency: 'USD',
            stock_quantity: 40,
            is_active: true,
            is_featured: true,
            brand: 'TrailGuard',
            tags: ['jacket', 'waterproof', 'outdoor', 'hiking'],
            attributes: { membrane: 'gore-tex', weight_grams: 350, pockets: 4 },
        },
    ];
    for (const product of products) {
        await catalogService.createProduct(product);
    }
    console.log('Created products:', products.length);
    // Create API key for the tenant
    const apiKey = await catalogService.createApiKey({
        tenant_id: tenant.id,
        name: 'Demo API Key',
        scopes: ['recommendations:read', 'recommendations:write'],
        rate_limit: 60,
        quota_daily: 10000,
    });
    console.log('Created API key:', apiKey.id);
    console.log('PLAINTEXT API KEY (save now):', apiKey.apiKey);
    await pool.end();
    await redis.quit();
    console.log('Seeding complete!');
}
seed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
});
//# sourceMappingURL=seed.js.map