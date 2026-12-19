import type { LLMProvider, ProviderName } from '@spearmint/shared';
export type ProviderConstructorOptions = {
    apiKey: string;
    baseURL?: string;
};
export declare function createProvider(name: ProviderName, opts: ProviderConstructorOptions): LLMProvider;
export declare function createProviders(names: ProviderName[], opts: Record<ProviderName, ProviderConstructorOptions>): Map<ProviderName, LLMProvider>;
export declare const DEFAULT_PROVIDER_ORDER: ProviderName[];
//# sourceMappingURL=factory.d.ts.map