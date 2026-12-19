import { OpenAI } from 'openai';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  LLMError,
  ProviderName,
  ProviderHealth,
  JSONSchema,
} from '@spearmint/shared';

/* ----------------------------------------------------------------
   Approximate token counter (GPT-2 cl100k style heuristic).
   Groq does not publish a public tokenizer; response usage is the
   source of truth for billing. Used only for pre-flight estimates.
----------------------------------------------------------------- */

const AVG_CHARS_PER_TOKEN = 4;

function approxTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / AVG_CHARS_PER_TOKEN));
}

/* ----------------------------------------------------------------
   Error normalization helper
----------------------------------------------------------------- */

function normalizeError(err: unknown, providerName: ProviderName): LLMError {
  const statusCode =
    (err as any)?.status ??
    (err as any)?.statusCode ??
    (err as any)?.response?.status;
  const headers = (err as any)?.headers ?? (err as any)?.response?.headers ?? {};
  const retryAfterHeader =
    headers['retry-after'] ?? headers['Retry-After'] ?? headers['retry_after'];
  const retryAfterMs = retryAfterHeader
    ? parseInt(String(retryAfterHeader), 10) * 1000
    : undefined;
  const isRateLimit = statusCode === 429;
  const isTransient =
    statusCode === 429 ||
    statusCode === 503 ||
    (statusCode ?? 0) >= 500 ||
    (err as any)?.code === 'ECONNRESET' ||
    (err as any)?.code === 'ETIMEDOUT';
  const isFatal =
    statusCode === 400 || statusCode === 401 || statusCode === 403;

  const e = new Error(
    (err as Error)?.message ?? String(err)
  ) as LLMError;
  e.provider = providerName;
  e.statusCode = statusCode;
  e.retryAfterMs = retryAfterMs;
  e.isRateLimit = isRateLimit;
  e.isTransient = isTransient;
  e.isFatal = isFatal;
  return e;
}

/* ----------------------------------------------------------------
   Structured output -> response_format builder
----------------------------------------------------------------- */

function buildResponseFormat(
  structuredOutput?: { schema: JSONSchema; strict?: boolean; mode?: 'json_schema' | 'json_object' }
): any {
  if (!structuredOutput) return undefined;
  if (structuredOutput.mode === 'json_object') return { type: 'json_object' };
  return {
    type: 'json_schema',
    json_schema: {
      name: 'structured_output',
      strict: !!structuredOutput.strict,
      schema: structuredOutput.schema,
    },
  };
}

/* ----------------------------------------------------------------
   Abstract base provider
----------------------------------------------------------------- */

export abstract class BaseLLMProvider implements LLMProvider {
  abstract readonly name: ProviderName;
  protected client: OpenAI;

  constructor({ apiKey, baseURL }: { apiKey: string; baseURL?: string }) {
    this.client = new OpenAI({ apiKey, baseURL, maxRetries: 0 });
  }

  abstract chat(request: LLMRequest): Promise<LLMResponse>;
  abstract stream(request: LLMRequest): AsyncIterable<LLMResponse>;
  abstract countTokens(text: string, model?: string): number;
  abstract estimateCost(
    inputTokens: number,
    outputTokens: number,
    model: string
  ): number;

  isAvailable(): boolean {
    return true;
  }

  health(): ProviderHealth {
    return {
      name: this.name,
      healthy: true,
      lastChecked: Date.now(),
      failureCount: 0,
    };
  }

  protected normalizeError(err: unknown): LLMError {
    return normalizeError(err, this.name);
  }

  protected buildResponseFormat(
    structuredOutput?: LLMRequest['structuredOutput']
  ): any {
    return buildResponseFormat(structuredOutput);
  }

  protected mapResponse(
    res: any,
    start: number,
    providerName: ProviderName,
    structured?: boolean
  ): LLMResponse {
    const choice = res.choices?.[0];
    const content = choice?.message?.content ?? '';
    let structuredOut: unknown;
    if (structured && content) {
      try {
        structuredOut = JSON.parse(content);
      } catch {
        structuredOut = undefined;
      }
    }
    return {
      text: content,
      model: res.model ?? '',
      provider: providerName,
      usage: {
        inputTokens: res.usage?.prompt_tokens ?? 0,
        outputTokens: res.usage?.completion_tokens ?? 0,
        cachedTokens: res.usage?.prompt_tokens_details?.cached_tokens,
      },
      latencyMs: Date.now() - start,
      structured: structuredOut,
      toolCalls: choice?.message?.tool_calls?.map((tc: any) => ({
        name: tc.function.name,
        arguments: JSON.parse(tc.function.arguments ?? '{}'),
      })),
      finishReason: choice?.finish_reason ?? 'stop',
      raw: res,
    };
  }
}
