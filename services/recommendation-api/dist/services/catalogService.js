"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCatalogService = createCatalogService;
function createCatalogService(deps) {
    const { db, log } = deps;
    return {
        async createTenant(input) {
            const id = crypto.randomUUID();
            const now = new Date().toISOString();
            const { rows } = await db.query(`INSERT INTO tenants (id, name, slug, plan, settings, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`, [id, input.name, input.slug ?? input.name.toLowerCase().replace(/\s+/g, '-'),
                input.plan ?? 'free', input.settings ?? {}, now, now]);
            return rows[0];
        },
        async listTenants() {
            const { rows } = await db.query('SELECT id, name, slug, plan, settings, created_at FROM tenants ORDER BY created_at DESC');
            return rows;
        },
        async createProduct(input) {
            const id = crypto.randomUUID();
            const now = new Date().toISOString();
            const { tenant_id, category_id, sku, name, description, short_description, price_cents, currency = 'USD', stock_quantity = 0, is_active = true, is_featured = false, brand, tags = [], attributes = {}, weight_grams, dimensions_cm, } = input;
            const { rows } = await db.query(`INSERT INTO products (
          id, tenant_id, category_id, sku, name, description, short_description,
          price_cents, currency, stock_quantity, is_active, is_featured, brand,
          tags, attributes, weight_grams, dimensions_cm, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING *`, [id, tenant_id, category_id, sku, name, description, short_description,
                price_cents, currency, stock_quantity, is_active, is_featured, brand,
                tags, JSON.stringify(attributes), weight_grams,
                dimensions_cm ? JSON.stringify(dimensions_cm) : null, now, now]);
            return rows[0];
        },
        async listProducts(query = {}) {
            const { tenant_id, category_id, is_active, min_price_cents, max_price_cents, limit = 20, offset = 0, } = query;
            let sql = `
        SELECT p.*, c.name as category_name
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        WHERE 1=1
      `;
            const params = [];
            let idx = 1;
            if (tenant_id) {
                sql += ` AND p.tenant_id = $${idx++}`;
                params.push(tenant_id);
            }
            if (category_id) {
                sql += ` AND p.category_id = $${idx++}`;
                params.push(category_id);
            }
            if (is_active !== undefined) {
                sql += ` AND p.is_active = $${idx++}`;
                params.push(is_active);
            }
            if (min_price_cents != null) {
                sql += ` AND p.price_cents >= $${idx++}`;
                params.push(min_price_cents);
            }
            if (max_price_cents != null) {
                sql += ` AND p.price_cents <= $${idx++}`;
                params.push(max_price_cents);
            }
            sql += ` ORDER BY p.is_featured DESC, p.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`;
            params.push(parseInt(limit, 10), parseInt(offset, 10));
            const { rows } = await db.query(sql, params);
            return rows;
        },
        async getProduct(id) {
            const { rows } = await db.query(`SELECT p.*, c.name as category_name
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         WHERE p.id = $1`, [id]);
            return rows[0] ?? null;
        },
        async updateProduct(id, input) {
            const fields = [];
            const params = [id];
            let idx = 2;
            const writable = ['category_id', 'sku', 'name', 'description', 'short_description',
                'price_cents', 'currency', 'stock_quantity', 'is_active', 'is_featured', 'brand',
                'tags', 'attributes', 'weight_grams', 'dimensions_cm'];
            for (const field of writable) {
                if (input[field] !== undefined) {
                    fields.push(`${field} = $${idx++}`);
                    params.push(input[field]);
                }
            }
            if (fields.length === 0)
                return null;
            fields.push(`updated_at = $${idx++}`);
            params.push(new Date().toISOString());
            const { rows } = await db.query(`UPDATE products SET ${fields.join(', ')} WHERE id = $1 RETURNING *`, params);
            return rows[0] ?? null;
        },
        async deleteProduct(id) {
            await db.query('DELETE FROM products WHERE id = $1', [id]);
        },
        async createCategory(input) {
            const id = crypto.randomUUID();
            const now = new Date().toISOString();
            const { rows } = await db.query(`INSERT INTO categories (id, tenant_id, name, slug, description, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [id, input.tenant_id, input.name, input.slug ?? input.name.toLowerCase().replace(/\s+/g, '-'),
                input.description ?? null, now, now]);
            return rows[0];
        },
        async createApiKey(input) {
            const argon2 = require('argon2');
            const id = crypto.randomUUID();
            const now = new Date().toISOString();
            const { tenant_id, name, scopes = [], rate_limit = 30, quota_daily = 1000, expires_at } = input;
            const rawKey = `sk_live_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
            const keyPrefix = rawKey.slice(0, 8);
            const keyHash = await argon2.hash(rawKey);
            const { rows } = await db.query(`INSERT INTO api_keys (id, tenant_id, name, key_prefix, key_hash, scopes,
         rate_limit, quota_daily, quota_used, expires_at, is_active, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`, [id, tenant_id, name, keyPrefix, keyHash, scopes, rate_limit, quota_daily, 0,
                expires_at ?? null, true, now, now]);
            return { ...rows[0], apiKey: rawKey };
        },
        async listApiKeys() {
            const { rows } = await db.query(`SELECT id, tenant_id, name, key_prefix, scopes, rate_limit, quota_daily,
         quota_used, expires_at, is_active, created_at, updated_at, last_used_at
         FROM api_keys ORDER BY created_at DESC`);
            return rows;
        },
    };
}
//# sourceMappingURL=catalogService.js.map