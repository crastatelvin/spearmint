"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAIProvider = void 0;
const base_1 = require("./base");
/* ----------------------------------------------------------------
   OpenAI provider — official SDK
----------------------------------------------------------------- */
class OpenAIProvider extends base_1.BaseLLMProvider {
    name = 'openai';
    defaultModel = 'gpt-4o-mini';
    constructor({ apiKey, baseURL }) {
        super({ apiKey, baseURL });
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
        return this.mapResponse(res, start, 'openai', !!request.structuredOutput);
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
                provider: 'openai',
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
        const rates = {
            'gpt-4o': { in: 2.5, out: 10.0 },
            'gpt-4o-mini': { in: 0.15, out: 0.6 },
            'gpt-4o (batch)': { in: 1.25, out: 5.0 },
            'gpt-4o-mini (batch)': { in: 0.075, out: 0.3 },
        };
        const r = rates[model] ?? { in: 0.15, out: 0.6 };
        return (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
    }
}
exports.OpenAIProvider = OpenAIProvider;
function approxTokens(text) {
    return Math.max(1, Math.ceil(text.length / 4));
}
//# sourceMappingURL=openai.js.map