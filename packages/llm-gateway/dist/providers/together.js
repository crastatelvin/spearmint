"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TogetherProvider = void 0;
const base_1 = require("./base");
/* ----------------------------------------------------------------
   Together AI provider — OpenAI-compatible baseURL
   https://api.together.ai/v1
----------------------------------------------------------------- */
class TogetherProvider extends base_1.BaseLLMProvider {
    name = 'together';
    defaultModel = 'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo';
    constructor({ apiKey, baseURL }) {
        super({
            apiKey,
            baseURL: baseURL ?? 'https://api.together.ai/v1',
        });
    }
    async chat(request) {
        const start = Date.now();
        const responseFormat = this.buildResponseFormat(request.structuredOutput);
        const res = await this.client.chat.completions.create({
            model: request.model ?? this.defaultModel,
            messages: request.messages,
            temperature: request.temperature,
            max_tokens: request.maxTokens,
            stream: false,
            response_format: responseFormat,
            tools: request.tools
                ? request.tools.map((t) => ({ type: 'function', function: t }))
                : undefined,
            tool_choice: request.toolChoice,
        });
        return this.mapResponse(res, start, 'together', !!request.structuredOutput);
    }
    async *stream(request) {
        const start = Date.now();
        const responseFormat = this.buildResponseFormat(request.structuredOutput);
        const stream = await this.client.chat.completions.create({
            model: request.model ?? this.defaultModel,
            messages: request.messages,
            temperature: request.temperature,
            max_tokens: request.maxTokens,
            stream: true,
            response_format: responseFormat,
        });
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
    countTokens(text, _model) {
        return approxTokens(text);
    }
    estimateCost(inputTokens, outputTokens, model) {
        // Together per-token rates vary by model; placeholder defaults.
        const rates = {
            'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo': { in: 0.18, out: 0.18 },
        };
        const r = rates[model] ?? { in: 0.2, out: 0.2 };
        return (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
    }
}
exports.TogetherProvider = TogetherProvider;
function approxTokens(text) {
    return Math.max(1, Math.ceil(text.length / 4));
}
//# sourceMappingURL=together.js.map