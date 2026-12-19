import { LLMProvider, LLMRequest, LLMResponse, ProviderName, ProviderHealth } from '@spearmint/shared';
interface CircuitState {
    failures: number;
    cooldownUntil: number;
    halfOpen: boolean;
    halfOpenCalls: number;
}
interface GatewayOptions {
    providers: Map<ProviderName, LLMProvider>;
    providerOrder?: ProviderName[];
    maxFailures?: number;
    cooldownMs?: number;
    halfOpenMaxCalls?: number;
    maxRetriesPerProvider?: number;
    baseBackoffMs?: number;
    maxBackoffMs?: number;
    costBudgetCents?: number;
}
export declare class LLMGateway {
    private providers;
    private order;
    private circuits;
    private readonly maxFailures;
    private readonly cooldownMs;
    private readonly halfOpenMaxCalls;
    private readonly maxRetriesPerProvider;
    private readonly baseBackoffMs;
    private readonly maxBackoffMs;
    private readonly costBudgetCents?;
    constructor(opts: GatewayOptions);
    chat(request: LLMRequest): Promise<LLMResponse>;
    stream(request: LLMRequest): AsyncIterable<LLMResponse>;
    healthCheckAll(): Promise<ProviderHealth[]>;
    getProviderHealth(name: ProviderName): ProviderHealth | undefined;
    getCircuitState(name: ProviderName): CircuitState | undefined;
    private selectProviderOrder;
    private isProviderAllowed;
    private recordSuccess;
    private recordFailure;
    private normalizeError;
    private collectStream;
    private backoff;
    private sleep;
}
export {};
//# sourceMappingURL=gateway.d.ts.map