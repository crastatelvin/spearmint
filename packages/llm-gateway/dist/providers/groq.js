"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GroqProvider = void 0;
const base_1 = require("./base");
/* ----------------------------------------------------------------
   Groq provider — OpenAI-compatible baseURL
   https://api.groq.com/openai/v1
----------------------------------------------------------------- */
class GroqProvider extends base_1.BaseLLMProvider {
    name = 'groq';
    defaultModel = 'llama-3.3-70b-versatile';
    constructor({ apiKey, baseURL }) {
        super({
            apiKey,
            baseURL: baseURL ?? 'https://api.groq.com/openai/v1',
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
        return this.mapResponse(res, start, 'groq', !!request.structuredOutput);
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
    countTokens(text, _model) {
        return approxTokens(text);
    }
    estimateCost(inputTokens, outputTokens, model) {
        // Groq llama pricing is ContactSales on dev plan. Use GPT-OSS public
        // rates as placeholder; production pricing must be confirmed via Groq console.
        const rates = {
            'openai/gpt-oss-120b': { in: 0.33, out: 0.71 },
            'openai/gpt-oss-20b': { in: 0.17, out: 0.36 },
            'llama-3.3-70b-versatile': { in: 0.5, out: 1.0 },
            'llama-3.1-8b-instant': { in: 0.1, out: 0.2 },
        };
        const r = rates[model] ?? { in: 0.5, out: 1.0 };
        return (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
    }
}
exports.GroqProvider = GroqProvider;
function approxTokens(text) {
    return Math.max(1, Math.ceil(text.length / 4));
}
//# sourceMappingURL=groq.js.map