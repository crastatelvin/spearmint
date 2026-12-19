import { OpenAI } from 'openai';
import type { LLMProvider, LLMRequest, LLMResponse, LLMError, ProviderName, ProviderHealth } from '@spearmint/shared';
export declare abstract class BaseLLMProvider implements LLMProvider {
    abstract readonly name: ProviderName;
    protected client: OpenAI;
    constructor({ apiKey, baseURL }: {
        apiKey: string;
        baseURL?: string;
    });
    abstract chat(request: LLMRequest): Promise<LLMResponse>;
    abstract stream(request: LLMRequest): AsyncIterable<LLMResponse>;
    abstract countTokens(text: string, model?: string): number;
    abstract estimateCost(inputTokens: number, outputTokens: number, model: string): number;
    isAvailable(): boolean;
    health(): ProviderHealth;
    protected normalizeError(err: unknown): LLMError;
    protected buildResponseFormat(structuredOutput?: LLMRequest['structuredOutput']): any;
    protected mapResponse(res: any, start: number, providerName: ProviderName, structured?: boolean): LLMResponse;
}
//# sourceMappingURL=base.d.ts.map