"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
function errorHandler(error, request, reply) {
    const log = request.log;
    const routePath = request.routeOptions?.url ?? request.url;
    // Standardized error response
    const statusCode = error.statusCode ?? 500;
    const code = error.code ?? 'INTERNAL_ERROR';
    const message = error.message ?? 'Internal server error';
    log.error({ err: error, statusCode, code, path: routePath, method: request.method }, 'Request error');
    // Don't leak internal details in production
    const response = {
        error: {
            code,
            message: process.env.NODE_ENV === 'production' && statusCode === 500 ? 'Internal server error' : message,
            statusCode,
        },
    };
    if (error.retryAfterMs) {
        response.error.retryAfter = Math.ceil(error.retryAfterMs / 1000);
        reply.header('Retry-After', String(Math.ceil(error.retryAfterMs / 1000)));
    }
    return reply.status(statusCode).send(response);
}
//# sourceMappingURL=errorHandler.js.map