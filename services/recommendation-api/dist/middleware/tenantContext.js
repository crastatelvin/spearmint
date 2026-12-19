"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tenantContext = tenantContext;
async function tenantContext(req, _reply) {
    console.log('[TENANT] start', Date.now());
    // Tenant ID from header or auth context
    const tenantId = req.headers['x-tenant-id'] ??
        req.auth?.tenantId ??
        undefined;
    if (!tenantId) {
        // Public routes (health) don't need tenant context; protected routes will reject
        console.log('[TENANT] end (no tenant)', Date.now());
        return;
    }
    // We cannot run async DB calls here easily in onRequest without await;
    // the actual RLS context is set per-query in the service layer using the
    // db client from the request. For now we attach tenantId to the request.
    req.tenantId = tenantId;
    console.log('[TENANT] end', Date.now());
}
//# sourceMappingURL=tenantContext.js.map