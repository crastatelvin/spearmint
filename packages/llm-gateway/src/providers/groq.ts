import { BaseLLMProvider } from './base';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  ProviderName,
} from '@spearmint/shared';

/* ----------------------------------------------------------------
   Groq provider — OpenAI-compatible baseURL
   https://api.groq.com/openai/v1
----------------------------------------------------------------- */

export class GroqProvider extends BaseLLMProvider implements LLMProvider {
  readonly name: ProviderName = 'groq';
  private readonly defaultModel = 'llama-3.3-70b-versatile';

  constructor({ apiKey, baseURL }: { apiKey: string; baseURL?: string }) {
    super({
      apiKey,
      baseURL: baseURL ?? 'https://api.groq.com/openai/v1',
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
      'groq',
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
        provider: 'groq',
        usage: {
          inputTokens: 0,
          outputTokens: 0,
        },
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
    // Groq llama pricing is ContactSales on dev plan. Use GPT-OSS public
    // rates as placeholder; production pricing must be confirmed via Groq console.
    const rates: Record<string, { in: number; out: number }> = {
      'openai/gpt-oss-120b': { in: 0.33, out: 0.71 },
      'openai/gpt-oss-20b': { in: 0.17, out: 0.36 },
      'llama-3.3-70b-versatile': { in: 0.5, out: 1.0 },
      'llama-3.1-8b-instant': { in: 0.1, out: 0.2 },
    };
    const r = rates[model] ?? { in: 0.5, out: 1.0 };
    return (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
  }
}

function approxTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
