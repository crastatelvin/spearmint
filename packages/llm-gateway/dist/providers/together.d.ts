import { BaseLLMProvider } from './base';
import type { LLMProvider, LLMRequest, LLMResponse, ProviderName } from '@spearmint/shared';
export declare class TogetherProvider extends BaseLLMProvider implements LLMProvider {
    readonly name: ProviderName;
    private readonly defaultModel;
    constructor({ apiKey, baseURL }: {
        apiKey: string;
        baseURL?: string;
    });
    chat(request: LLMRequest): Promise<LLMResponse>;
    stream(request: LLMRequest): AsyncIterable<LLMResponse>;
    countTokens(text: string, _model?: string): number;
    estimateCost(inputTokens: number, outputTokens: number, model: string): number;
}
//# sourceMappingURL=together.d.ts.map