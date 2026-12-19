import { BaseLLMProvider } from './base';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  ProviderName,
} from '@spearmint/shared';

/* ----------------------------------------------------------------
   Together AI provider — OpenAI-compatible baseURL
   https://api.together.ai/v1
----------------------------------------------------------------- */

export class TogetherProvider extends BaseLLMProvider implements LLMProvider {
  readonly name: ProviderName = 'together';
  private readonly defaultModel =
    'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo';

  constructor({ apiKey, baseURL }: { apiKey: string; baseURL?: string }) {
    super({
      apiKey,
      baseURL: baseURL ?? 'https://api.together.ai/v1',
    });
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    const start = Date.now();
    const responseFormat = this.buildResponseFormat(request.structuredOutput);
    const res = await this.client.chat.completions.create({
      model: request.model ?? this.defaultModel,
      messages: request.messages as any,
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      stream: false,
      response_format: responseFormat,
      tools: request.tools
        ? request.tools.map((t) => ({ type: 'function', function: t }))
        : undefined,
      tool_choice: request.toolChoice as any,
    } as any);
    return this.mapResponse(
      res,
      start,
      'together',
      !!request.structuredOutput
    );
  }

  async *stream(request: LLMRequest): AsyncIterable<LLMResponse> {
    const start = Date.now();
    const responseFormat = this.buildResponseFormat(request.structuredOutput);
    const stream = await this.client.chat.completions.create({
      model: request.model ?? this.defaultModel,
      messages: request.messages as any,
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      stream: true,
      response_format: responseFormat,
    } as any) as unknown as AsyncIterable<any>;
    let accumulated = '';
    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content ?? '';
      accumulated += delta;
      yield {
        text: accumulated,
        model: chunk.model ?? '',
        provider: 'together',
        usage: { inputTokens: 0, outputTokens: 0 },
        latencyMs: Date.now() - start,
        finishReason: chunk.choices?.[0]?.finish_reason ?? '',
        raw: chunk,
      };
    }
  }

  countTokens(text: string, _model?: string): number {
    return approxTokens(text);
  }

  estimateCost(inputTokens: number, outputTokens: number, model: string): number {
    // Together per-token rates vary by model; placeholder defaults.
    const rates: Record<string, { in: number; out: number }> = {
      'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo': { in: 0.18, out: 0.18 },
    };
    const r = rates[model] ?? { in: 0.2, out: 0.2 };
    return (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
  }
}

function approxTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
