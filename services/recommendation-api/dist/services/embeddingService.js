"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createEmbeddingService = createEmbeddingService;
const openai_1 = require("openai");
function createEmbeddingService(deps) {
    const { db, redis, log } = deps;
    return {
        async generateEmbedding(productId, force = false) {
            const cacheKey = `embedding:${productId}`;
            if (!force) {
                const cached = await redis.get(cacheKey);
                if (cached)
                    return JSON.parse(cached);
            }
            const { rows } = await db.query('SELECT id, name, description, short_description, tags, attributes FROM products WHERE id = $1', [productId]);
            if (rows.length === 0)
                throw new Error('Product not found');
            const product = rows[0];
            const text = [
                product.name,
                product.short_description ?? '',
                product.description ?? '',
                product.tags.join(' '),
                JSON.stringify(product.attributes ?? {}),
            ].filter(Boolean).join(' ');
            const openai = new openai_1.OpenAI({ apiKey: process.env.OPENAI_API_KEY });
            const emb = await openai.embeddings.create({
                model: process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small',
                input: text,
            });
            const vector = emb.data[0].embedding;
            await db.query(`UPDATE products SET embedding = $1::vector, embedding_model = $2, embedding_version = $3, embedded_at = now()
         WHERE id = $4`, [JSON.stringify(vector), process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small', '1', productId]);
            const result = { productId, model: process.env.EMBEDDING_MODEL, dim: vector.length, generatedAt: new Date().toISOString() };
            await redis.setex(cacheKey, 86400, JSON.stringify(result));
            return result;
        },
        async generateBatch(productIds, force = false) {
            const results = [];
            for (const id of productIds) {
                try {
                    results.push({ productId: id, ...(await this.generateEmbedding(id, force)) });
                }
                catch (err) {
                    results.push({ productId: id, error: err.message });
                }
            }
            return results;
        },
    };
}
//# sourceMappingURL=embeddingService.js.map