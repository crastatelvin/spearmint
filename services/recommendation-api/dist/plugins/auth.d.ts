import type { AuthContext } from '@spearmint/shared';
export declare const authPlugin: (fastify: import("fastify").FastifyInstance<import("fastify").RawServerDefault, import("http").IncomingMessage, import("http").ServerResponse<import("http").IncomingMessage>, import("fastify").FastifyBaseLogger, import("fastify").FastifyTypeProviderDefault>) => Promise<void>;
declare module 'fastify' {
    interface FastifyRequest {
        clerkUser: {
            userId: string;
            sessionId: string;
        } | null;
        apiKey: AuthContext | null;
        auth: AuthContext | null;
    }
}
//# sourceMappingURL=auth.d.ts.map