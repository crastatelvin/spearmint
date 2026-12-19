import { Pool } from 'pg';
import { FastifyBaseLogger } from 'fastify';
export declare function createCatalogService(deps: {
    db: Pool;
    log: FastifyBaseLogger;
}): {
    createTenant(input: any): Promise<any>;
    listTenants(): Promise<any[]>;
    createProduct(input: any): Promise<any>;
    listProducts(query?: any): Promise<any[]>;
    getProduct(id: string): Promise<any>;
    updateProduct(id: string, input: any): Promise<any>;
    deleteProduct(id: string): Promise<void>;
    createCategory(input: any): Promise<any>;
    createApiKey(input: any): Promise<any>;
    listApiKeys(): Promise<any[]>;
};
//# sourceMappingURL=catalogService.d.ts.map