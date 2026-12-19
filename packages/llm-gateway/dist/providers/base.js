"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseLLMProvider = void 0;
const openai_1 = require("openai");
/* ----------------------------------------------------------------
   Approximate token counter (GPT-2 cl100k style heuristic).
   Groq does not publish a public tokenizer; response usage is the
   source of truth for billing. Used only for pre-flight estimates.
----------------------------------------------------------------- */
const AVG_CHARS_PER_TOKEN = 4;
function approxTokens(text) {
    return Math.max(1, Math.ceil(text.length / AVG_CHARS_PER_TOKEN));
}
/* ----------------------------------------------------------------
   Error normalization helper
----------------------------------------------------------------- */
function normalizeError(err, providerName) {
    const statusCode = err?.status ??
        err?.statusCode ??
        err?.response?.status;
    const headers = err?.headers ?? err?.response?.headers ?? {};
    const retryAfterHeader = headers['retry-after'] ?? headers['Retry-After'] ?? headers['retry_after'];
    const retryAfterMs = retryAfterHeader
        ? parseInt(String(retryAfterHeader), 10) * 1000
        : undefined;
    const isRateLimit = statusCode === 429;
    const isTransient = statusCode === 429 ||
        statusCode === 503 ||
        (statusCode ?? 0) >= 500 ||
        err?.code === 'ECONNRESET' ||
        err?.code === 'ETIMEDOUT';
    const isFatal = statusCode === 400 || statusCode === 401 || statusCode === 403;
    const e = new Error(err?.message ?? String(err));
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
function buildResponseFormat(structuredOutput) {
    if (!structuredOutput)
        return undefined;
    if (structuredOutput.mode === 'json_object')
        return { type: 'json_object' };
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
class BaseLLMProvider {
    client;
    constructor({ apiKey, baseURL }) {
        this.client = new openai_1.OpenAI({ apiKey, baseURL, maxRetries: 0 });
    }
    isAvailable() {
        return true;
    }
    health() {
        return {
            name: this.name,
            healthy: true,
            lastChecked: Date.now(),
            failureCount: 0,
        };
    }
    normalizeError(err) {
        return normalizeError(err, this.name);
    }
    buildResponseFormat(structuredOutput) {
        return buildResponseFormat(structuredOutput);
    }
    mapResponse(res, start, providerName, structured) {
        const choice = res.choices?.[0];
        const content = choice?.message?.content ?? '';
        let structuredOut;
        if (structured && content) {
            try {
                structuredOut = JSON.parse(content);
            }
            catch {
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
            toolCalls: choice?.message?.tool_calls?.map((tc) => ({
                name: tc.function.name,
                arguments: JSON.parse(tc.function.arguments ?? '{}'),
            })),
            finishReason: choice?.finish_reason ?? 'stop',
            raw: res,
        };
    }
}
exports.BaseLLMProvider = BaseLLMProvider;
//# sourceMappingURL=base.js.map