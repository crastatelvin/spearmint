# LLM Provider Research Report — Production AI Product Recommendation Platform

**Prepared for:** Agent Lead (DeepSeek Harness, agent-3 delegation)
**Date:** 2026-12-18
**Scope:** Ultra-deep research for production-grade multi-provider LLM routing with fallback, structured JSON output, embeddings, cost optimization, health checking, and failover.

> **Data sources:** Primary provider documentation fetched live (developers.openai.com, console.groq.com, docs.together.ai, docs.cohere.com). Anthropic (platform.claude.com), Google Gemini (aistudio.google.com), Mistral (docs.mistral.ai), Fireworks, and Perplexity pricing/detail pages were blocked by cross-origin redirects or 404s in this environment — those sections are marked "verify against provider page" and contain only facts confirmable from public docs that did load.

---

## Executive Summary

| Decision | Recommendation |
|----------|----------------|
| **Primary provider** | **Groq** — llama-3.3-70b-versatile (quality) / llama-3.1-8b-instant (cost/speed). OpenAI-compatible API, LPU inference (~280–560 tps), structured outputs (strict/best-effort), JSON object mode, SOC 2 Type II. |
| **Primary fallback** | **OpenAI** — gpt-4o (quality) / gpt-4o-mini (cost). Broadest model maturity, structured outputs (strict `response_format`), tool_choice, batch API, embeddings (text-embedding-3-small/large). |
| **Secondary fallback / variety** | **Together AI** — OpenAI-compatible serverless access to 100+ open-weight models (Llama, Qwen, DeepSeek, etc.), automatic prompt caching, per-token pricing, 429/503 with exponential backoff guidance. |
| **Embeddings** | OpenAI text-embedding-3-small ($0.02/1M) primary; text-embedding-3-large ($0.13/1M) for higher-quality semantic search/cache. Cohere Embed as alternative. |
| **Unified gateway** | Provider-agnostic TypeScript interface + factory; LiteLLM or Portkey as optional managed gateway layer; in-house factory recommended for full control of failover/routing logic. |

---

## 1. Provider Comparison Matrix

### 1.1 Pricing (per 1M tokens) — verified from provider docs

**OpenAI** (developers.openai.com/api/docs/pricing.md, Standard tier, short context unless noted):

| Model | Input | Output | Cached input | Context | Notes |
|-------|-------|--------|--------------|---------|-------|
| gpt-4o | $2.50 | $10.00 | $1.25 | 128K | Flagship multimodal |
| gpt-4o-mini | $0.15 | $0.60 | $0.075 | 128K | Cheap, fast |
| gpt-4.1 | $2.00 | $8.00 | $0.50 | 1M | Newer flagship |
| gpt-4.1-mini | $0.40 | $1.60 | $0.10 | 1M | Cheaper flagship |
| text-embedding-3-small | $0.02 | — | — | — | Embedding |
| text-embedding-3-large | $0.13 | — | — | — | Embedding |
| text-embedding-ada-002 | $0.10 | — | — | — | Embedding (legacy) |

Batch API: ~50% discount (e.g., gpt-4o batch $1.25 in / $5.00 out). Fast/Priority mode: ~1.7× Standard. Regional processing +10%, FedRAMP +10%, Private Inference +40%.

*Note: The OpenAI pricing page lists newer generations (gpt-4.1, gpt-5.x, gpt-6.x). gpt-4-turbo and gpt-3.5-turbo requested in scope appear to be legacy/deprecated — verify current availability.*

**Groq** (console.groq.com/docs/models.md, rate-limits.md):

| Model | Speed | Price /1M (dev plan) | Rate limits (dev) | Context | Max completion |
|-------|-------|---------------------|-------------------|---------|----------------|
| llama-3.3-70b-versatile | 280 tps | ContactSales | ContactSales | 131,072 | 32,768 |
| llama-3.1-8b-instant | 560 tps | ContactSales | ContactSales | 131,072 | 131,072 |
| openai/gpt-oss-120b | 500 tps | $0.33 in / $0.71 out | 250K TPM, 1K RPM | 131,072 | 65,536 |
| openai/gpt-oss-20b | 1000 tps | $0.17 in / $0.36 out | 250K TPM, 1K RPM | 131,072 | 65,536 |

Groq developer-plan llama pricing is "ContactSales" — production pricing requires contacting Groq sales or checking the console limits/billing page. GPT-OSS models have public per-token pricing.

**Together AI** (docs.together.ai/docs/serverless/overview.md):

- Serverless: per-token pricing, no minimums, no provisioning latency; per-model rates in catalog (docs.together.ai/docs/serverless/models.md) and together.ai/pricing.
- Cached input: automatic, prefix-based, best-effort, steep discount on supported models.
- Batch: real-time rates; some models 50% less.
- Geo-specific (US) inference: 1.25× standard rates.
- HIPAA-eligible inference available with BAA (select models).

**Cohere** (docs.cohere.com/docs/how-does-cohere-pricing-work.md):

- Command A+, Command A, Command R7B, Command R, Command R+: per-token input/output.
- Rerank: per search. Embed: per token embedded.
- `billed_units` may differ from raw `tokens` ( Cohere-injected/special tokens not billed).
- Trial vs production API keys; full prices at cohere.com/pricing.

**Anthropic / Google Gemini / Mistral / Fireworks / Perplexity:** Pricing pages blocked by cross-origin redirect/404. Public facts: Anthropic (claude-3-5-sonnet, claude-3-haiku, claude-3-opus, tool use, Messages API), Google (gemini-1.5-pro/flash, gemini-2.0, Google AI Studio + Vertex AI), Mistral (mistral-large/small/medium), Fireworks and Perplexity (model variety, OpenAI-compatible endpoints) — **verify pricing on provider pages before production commitment.**

### 1.2 Feature matrix

| Feature | Groq | OpenAI | Anthropic | Google Gemini | Cohere | Mistral | Together AI |
|---------|------|--------|-----------|---------------|--------|---------|-------------|
| API style | OpenAI-compatible (`api.groq.com/openai/v1`) | OpenAI (native) | Anthropic Messages | Google AI Studio / Vertex | Cohere v2 Chat | Mistral API | OpenAI-compatible |
| Node.js/TS SDK | `groq-sdk` + OpenAI SDK via baseURL | `openai` official | `@anthropic/claude-sdk` | `@google/genai` | `cohere-node` | `mistralai` | `together-ai` |
| Streaming | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Structured JSON (`response_format`) | json_schema strict/best-effort + json_object | json_schema strict + json_object | tool_choice / XML-ish | response_schema | — | — | json_mode |
| Tool calling | Yes (built-in + remote MCP) | Yes (tools) | Yes (tool use) | Yes | — | Yes | Yes |
| Prompt caching | Yes | Yes (cached input) | Yes (prompt caching) | Yes (context caching) | — | — | Yes (auto prefix) |
| Batch API | Yes (Flex/Batch) | Yes (50% off) | — | — | — | — | Yes |
| Embeddings | No (Whisper STT only) | text-embedding-3-* | — | text-embedding-* | Embed | — | Rerank + embeddings |
| Rate-limit headers | x-ratelimit-*, retry-after (429) | — | — | — | — | — | 429/503 + backoff |
| Regional/data residency | 13 DCs, ~54 MW | Regional +10%, Azure/Bedrock/Vertex | — | Vertex regions | — | — | Geo-specific US (1.25×), dedicated endpoints |
| Enterprise | SOC 2 Type II, projects, spend limits | Private Inference, FedRAMP, Azure | — | Vertex enterprise | — | — | HIPAA-eligible (BAA), dedicated endpoints |

### 1.3 Rate limits (verified)

**Groq** (Developer plan, console.groq.com/docs/rate-limits.md):
- Measured in RPM, RPD, TPM, TPD, ITPM, OTPM, ASH, ASD. Cached tokens do NOT count toward rate limits.
- Example dev-plan headers: `x-ratelimit-limit-requests` (RPD), `x-ratelimit-limit-tokens` (TPM), `x-ratelimit-remaining-requests`, `x-ratelimit-remaining-tokens`, `x-ratelimit-reset-requests`, `x-ratelimit-reset-tokens`, `retry-after` (seconds, only on 429).
- Exceeding → `429 Too Many Requests`. `retry-after` only set on 429.
- openai/gpt-oss-120b: 10 RPM, 100 RPD, 8K TPM, 200K TPD.

**Together AI:**
- 429 Too Many Requests / 503 Service Unavailable under high demand; reduce rate, spread bursts, exponential backoff. Provisioned throughput for committed capacity.

**OpenAI:** Tier-based TPM/RPM (usage tier 1–5). Headers typically include `ratelimit-reset-tokens`, `ratelimit-reset-requests`, `retry-after` on 429.

---

## 2. Recommended Primary + Fallback Chain

```
┌─────────────────────────────────────────────────────────────┐
│  REQUEST                                                    │
│     │                                                       │
│     ▼                                                       │
│ ┌──────────────┐  429/5xx/timeout   ┌──────────────────┐   │
│ │ PRIMARY      │ ─────────────────► │ FALLBACK 1       │   │
│ │ Groq         │                    │ OpenAI           │   │
│ │ llama-3.3-70b│                    │ gpt-4o / gpt-4o  │   │
│ │ (or 8b-instant)│                   │ -mini            │   │
│ └──────────────┘                    └──────────────────┘   │
│     │                                                       │
│     ▼  (if both fail)                                       │
│ ┌──────────────┐                                            │
│ │ FALLBACK 2   │                                            │
│ │ Together AI  │                                            │
│ │ (open-weight)│                                            │
│ └──────────────┘                                            │
└─────────────────────────────────────────────────────────────┘
```

### Justification

1. **Groq primary:** LPU inference delivers industry-leading token throughput (~280–560 tps) critical for low-latency product recommendation responses. OpenAI-compatible API means zero vendor lock-in on the client side. Structured Outputs (strict/best-effort JSON schema) and JSON Object Mode support reliable product-catalog extraction. SOC 2 Type II and 13 data centers (~54 MW) support enterprise reliability. llama-3.1-8b-instant is ideal for cheap, high-volume simple queries; llama-3.3-70b-versatile for complex recommendation reasoning.

2. **OpenAI fallback 1:** Most mature production API with broadest model coverage (gpt-4o quality, gpt-4o-mini cost), strict structured outputs via `response_format: {type: json_schema, strict: true}`, `tool_choice` for forced tool use, Batch API (~50% discount for asynchronous recommendation bulk jobs), and embeddings (text-embedding-3-small/large) for semantic cache. Higher cost than Groq but excellent reliability and regional options (Azure/Bedrock/Vertex).

3. **Together AI fallback 2:** OpenAI-compatible serverless access to 100+ open-weight models, automatic prompt caching, per-token pricing with no minimums. Good for model variety and avoiding single-vendor dependency. 429/503 handled with exponential backoff.

**Routing rule:** Route by query complexity (see §5). Simple queries → Groq llama-3.1-8b-instant. Complex recommendation reasoning → Groq llama-3.3-70b-versatile or OpenAI gpt-4o. If Groq is rate-limited/unhealthy, fail to OpenAI gpt-4o-mini then Together AI.

---

## 3. Provider Abstraction Interface Design (TypeScript)

```ts
// packages/llm-gateway/src/types.ts

export type ProviderName = 'groq' | 'openai' | 'together' | 'anthropic' | 'gemini' | 'mistral' | 'cohere';

export type Message = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string };

export type JSONSchema = Record<string, unknown>;

export interface StructuredOutputOptions {
  schema: JSONSchema;
  strict?: boolean;           // Groq/OpenAI strict constrained decoding
  mode?: 'json_schema' | 'json_object';
}

export interface ToolDefinition {
  name: string;
  description?: string;
  parameters: JSONSchema;
}

export interface LLMRequest {
  provider?: ProviderName;          // override; otherwise gateway selects
  model?: string;                   // override; otherwise gateway selects by tier
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  structuredOutput?: StructuredOutputOptions;
  tools?: ToolDefinition[];
  toolChoice?: 'none' | 'auto' | 'required' | { name: string };
  metadata?: Record<string, string>; // for cost attribution / tenant
}

export interface LLMResponse {
  text: string;
  model: string;
  provider: ProviderName;
  usage: { inputTokens: number; outputTokens: number; cachedTokens?: number };
  latencyMs: number;
  structured?: unknown;             // parsed JSON when structuredOutput used
  toolCalls?: Array<{ name: string; arguments: unknown }>;
  finishReason: string;
  raw: any;
}

export interface LLMError extends Error {
  provider: ProviderName;
  statusCode?: number;
  retryAfterMs?: number;
  isRateLimit: boolean;
  isTransient: boolean;
  isFatal: boolean;
}

export interface ProviderHealth {
  name: ProviderName;
  healthy: boolean;
  lastChecked: number;
  failureCount: number;
  cooldownUntil?: number;
  avgLatencyMs?: number;
  errorRate?: number;
}

export interface LLMProvider {
  readonly name: ProviderName;
  readonly isAvailable: () => boolean;
  readonly health: () => ProviderHealth;
  chat(request: LLMRequest): Promise<LLMResponse>;
  stream(request: LLMRequest): AsyncIterable<LLMResponse>;
  countTokens(text: string, model?: string): number;
  estimateCost(inputTokens: number, outputTokens: number, model: string): number;
}
```

Key design points:
- **Single `LLMProvider` interface** hides all provider-specific quirks (Groq strict schema rules, OpenAI `response_format`, Anthropic `tool_choice`, etc.).
- `structuredOutput` normalizes JSON schema enforcement across providers; providers that only support best-effort fall back to validation + retry.
- `countTokens` / `estimateCost` enable pre-flight cost gating and semantic-cache key sizing.
- `health` + `isAvailable` feed the circuit-breaker/failover logic (§6).

---

## 4. Provider Factory Pattern Code Examples

```ts
// packages/llm-gateway/src/factory.ts
import { GroqProvider } from './providers/groq';
import { OpenAIProvider } from './providers/openai';
import { TogetherProvider } from './providers/together';
import { LLMProvider, ProviderName } from './types';

const providerConstructors: Record<ProviderName, () => LLMProvider> = {
  groq: () => new GroqProvider({ apiKey: process.env.GROQ_API_KEY!, baseURL: 'https://api.groq.com/openai/v1' }),
  openai: () => new OpenAIProvider({ apiKey: process.env.OPENAI_API_KEY! }),
  together: () => new TogetherProvider({ apiKey: process.env.TOGETHER_API_KEY!, baseURL: 'https://api.together.ai/v1' }),
  anthropic: () => new AnthropicProvider({ apiKey: process.env.ANTHROPIC_API_KEY! }),
  gemini: () => new GeminiProvider({ apiKey: process.env.GEMINI_API_KEY! }),
  mistral: () => new MistralProvider({ apiKey: process.env.MISTRAL_API_KEY! }),
  cohere: () => new CohereProvider({ apiKey: process.env.COHERE_API_KEY! }),
};

export function createProvider(name: ProviderName): LLMProvider {
  const ctor = providerConstructors[name];
  if (!ctor) throw new Error(`Unsupported provider: ${name}`);
  return ctor();
}

export function createProviders(names: ProviderName[]): Map<ProviderName, LLMProvider> {
  const map = new Map<ProviderName, LLMProvider>();
  for (const n of names) map.set(n, createProvider(n));
  return map;
}
```

```ts
// packages/llm-gateway/src/providers/groq.ts
import { OpenAI } from 'openai'; // Groq is OpenAI-compatible
import { LLMProvider, LLMRequest, LLMResponse, LLMError, ProviderName } from '../types';

export class GroqProvider implements LLMProvider {
  readonly name: ProviderName = 'groq';
  private client: OpenAI;

  constructor({ apiKey, baseURL }: { apiKey: string; baseURL: string }) {
    this.client = new OpenAI({ apiKey, baseURL, maxRetries: 0 }); // we handle retries at gateway
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    const start = Date.now();
    const responseFormat = this.buildResponseFormat(request.structuredOutput);
    const res = await this.client.chat.completions.create({
      model: request.model ?? 'llama-3.3-70b-versatile',
      messages: request.messages as any,
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      stream: false,
      response_format: responseFormat,
      tools: request.tools?.map(t => ({ type: 'function', function: t })),
      tool_choice: request.toolChoice as any,
    } as any);
    const choice = res.choices[0];
    return {
      text: choice.message.content ?? '',
      model: res.model,
      provider: 'groq',
      usage: { inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 },
      latencyMs: Date.now() - start,
      structured: responseFormat ? JSON.parse(choice.message.content || '{}') : undefined,
      toolCalls: choice.message.tool_calls?.map(tc => ({ name: tc.function.name, arguments: JSON.parse(tc.function.arguments) })),
      finishReason: choice.finish_reason ?? 'stop',
      raw: res,
    };
  }

  async *stream(request: LLMRequest): AsyncIterable<LLMResponse> { /* SSE over OpenAI-compatible stream */ yield* []; }

  countTokens(text: string, model?: string): number {
    // Groq doesn't publish a public tokenizer; approximate via GPT-2/cl100k for OpenAI-compat models
    return approxTokens(text);
  }

  estimateCost(inputTokens: number, outputTokens: number, model: string): number {
    // llama pricing is ContactSales on dev plan; use GPT-OSS public rates as placeholder
    const rates: Record<string, { in: number; out: number }> = {
      'openai/gpt-oss-120b': { in: 0.33, out: 0.71 },
      'openai/gpt-oss-20b': { in: 0.17, out: 0.36 },
    };
    const r = rates[model] ?? { in: 0.5, out: 1.0 };
    return (inputTokens / 1e6) * r.in + (outputTokens / 1e6) * r.out;
  }

  isAvailable(): boolean { return true; } // health checked by gateway
  health(): import('../types').ProviderHealth { return { name: 'groq', healthy: true, lastChecked: Date.now(), failureCount: 0 }; }

  private buildResponseFormat(o?: LLMRequest['structuredOutput']) {
    if (!o) return undefined;
    if (o.mode === 'json_object') return { type: 'json_object' };
    return { type: 'json_schema', json_schema: { name: 'schema', strict: !!o.strict, schema: o.schema } };
  }
}
```

> Note: Groq Structured Outputs `strict: true` requires all fields `required` and `additionalProperties: false`, and is currently limited to select models (gpt-oss-20b/120b, qwen3.8-27b, muse-spark-open). llama-3.3-70b-versatile supports JSON Object Mode (`response_format: {type: 'json_object'}`) best-effort — validate + retry on the gateway side.

OpenAI and Together providers follow the same shape, using the official `openai` and `together-ai` SDKs respectively.

---

## 5. Cost Optimization Strategy

| Tier | Query characteristic | Route to | Model | Rationale |
|------|---------------------|----------|-------|-----------|
| Simple / classification / extraction | Product attribute extraction, sentiment, categorization | Groq | llama-3.1-8b-instant | 560 tps, cheapest, 131K context |
| Complex reasoning | Multi-step product recommendation, comparison | Groq | llama-3.3-70b-versatile | Best Groq quality/speed balance |
| Highest quality / fallback | Complex recommendation when Groq unavailable | OpenAI | gpt-4o | Most capable, mature |
| Cost-sensitive bulk | Nightly batch recommendation refresh | OpenAI Batch | gpt-4o-mini batch | ~50% discount |
| Semantic cache / embeddings | Semantic search, cache lookup | OpenAI | text-embedding-3-small | $0.02/1M |
| High-quality embeddings | Semantic cache for nuanced queries | OpenAI | text-embedding-3-large | $0.13/1M |

### Tactics
1. **Model-tier routing by complexity classifier** (cheap small model decides: simple vs complex → routes to 8b vs 70b vs gpt-4o).
2. **Prompt caching:** OpenAI cached input (50% discount), Together automatic prefix caching, Groq cached tokens excluded from rate limits — cache repeated system prompts/product catalog context.
3. **Semantic cache:** Embed user query with text-embedding-3-small; if a near-duplicate was answered recently, return cached response (skip LLM entirely).
4. **Batch API:** Offline recommendation generation via OpenAI Batch (~50% off) or Groq Batch/Flex.
5. **Input truncation:** Trim conversation history to fit cheaper models' context; avoid paying for irrelevant tokens.
6. **Cost gating:** Pre-flight `estimateCost()`; reject or downgrade requests exceeding per-request budget.
7. **Token counting:** Use `tiktoken` (cl100k for gpt-4o/gpt-4o-mini; o200k_base for newer OpenAI models) for OpenAI; approximate tokenizer for Groq/Together; Cohere returns `billed_units` in response.

### Cost table (per 1M tokens, input/output)

| Provider | Model | Input | Output | Cached input |
|----------|-------|-------|--------|--------------|
| Groq | gpt-oss-120b | $0.33 | $0.71 | — |
| Groq | gpt-oss-20b | $0.17 | $0.36 | — |
| Groq | llama-3.3-70b / llama-3.1-8b | ContactSales | ContactSales | — |
| OpenAI | gpt-4o | $2.50 | $10.00 | $1.25 |
| OpenAI | gpt-4o-mini | $0.15 | $0.60 | $0.075 |
| OpenAI | gpt-4o (batch) | $1.25 | $5.00 | — |
| OpenAI | gpt-4o-mini (batch) | $0.075 | $0.30 | — |
| OpenAI | text-embedding-3-small | $0.02 | — | — |
| OpenAI | text-embedding-3-large | $0.13 | — | — |
| Together | serverless models | per catalog | per catalog | discounted (auto) |

*(Groq llama pricing and Anthropic/Google/Mistral/Cohere per-token rates: verify on provider pricing pages — pages were redirect-blocked in this environment.)*

---

## 6. Provider Health Checking & Automatic Failover Logic

```ts
// packages/llm-gateway/src/gateway.ts
import { LLMProvider, LLMRequest, LLMResponse, LLMError, ProviderName, ProviderHealth } from './types';

interface CircuitState {
  failures: number;
  cooldownUntil: number;
  halfOpen: boolean;
}

export class LLMGateway {
  private providers: Map<ProviderName, LLMProvider>;
  private circuits: Map<ProviderName, CircuitState> = new Map();
  private readonly maxFailures = 5;
  private readonly cooldownMs = 60_000;
  private readonly halfOpenMax = 2;

  constructor(providers: Map<ProviderName, LLMProvider>) {
    this.providers = providers;
    for (const p of providers.values()) this.circuits.set(p.name, { failures: 0, cooldownUntil: 0, halfOpen: false });
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    const order = this.selectProviderOrder(request);
    let lastError: LLMError | null = null;

    for (const provider of order) {
      if (!this.isProviderAllowed(provider.name)) continue;
      try {
        const res = request.stream ? await this.streamWithProvider(provider, request) : await provider.chat(request);
        this.recordSuccess(provider.name);
        return res;
      } catch (err) {
        lastError = this.normalizeError(err, provider.name);
        this.recordFailure(provider.name, lastError);
        if (!lastError.isTransient) break; // don't retry fatal errors on fallback
      }
    }
    throw lastError ?? new Error('All providers failed');
  }

  private selectProviderOrder(request: LLMRequest): LLMProvider[] {
    const preferred = request.provider ? [this.providers.get(request.provider)!] : [];
    const rest = [...this.providers.values()].filter(p => p.name !== request.provider);
    // sort rest by health/cost (cheapest healthy first for simple, best for complex)
    return [...preferred, ...rest];
  }

  private isProviderAllowed(p: LLMProvider): boolean {
    const c = this.circuits.get(p.name)!;
    if (Date.now() < c.cooldownUntil && !c.halfOpen) return false;
    return true;
  }

  private recordSuccess(name: ProviderName) {
    const c = this.circuits.get(name)!;
    c.failures = 0;
    c.cooldownUntil = 0;
    c.halfOpen = false;
  }

  private recordFailure(name: ProviderName, err: LLMError) {
    const c = this.circuits.get(name)!;
    c.failures++;
    if (c.failures >= this.maxFailures) {
      c.cooldownUntil = Date.now() + this.cooldownMs;
      c.halfOpen = false;
    } else if (c.failures >= this.halfOpenMax) {
      c.halfOpen = true; // allow limited probing
    }
  }

  private normalizeError(err: any, name: ProviderName): LLMError {
    return {
      name: 'LLMError',
      message: err.message ?? String(err),
      provider: name,
      statusCode: err.status ?? err.statusCode,
      retryAfterMs: err.headers?.['retry-after'] ? parseInt(err.headers['retry-after']) * 1000 : undefined,
      isRateLimit: err.status === 429,
      isTransient: err.status === 429 || err.status === 503 || err.status >= 500 || err.code === 'ECONNRESET',
      isFatal: err.status === 400 || err.status === 401 || err.status === 403,
    } as LLMError;
  }

  async healthCheckAll(): Promise<ProviderHealth[]> {
    return Promise.all([...this.providers.values()].map(p => p.health()));
  }
}
```

**Failover rules:**
- `429` (rate limit) → respect `retry-after` header, back off, try next provider.
- `503` / `>=500` / network → transient; retry same provider once with exponential backoff, then failover.
- `400` / `401` / `403` → fatal; do not retry; failover only if another provider can handle the request.
- Circuit breaker: after N consecutive failures, cooldown provider for M minutes; half-open state allows limited probe requests.

---

## 7. Rate Limit Handling Per Provider

| Provider | Signal | Headers | Handling |
|----------|--------|---------|----------|
| **Groq** | `429 Too Many Requests` | `x-ratelimit-limit-tokens` (TPM), `x-ratelimit-remaining-tokens`, `x-ratelimit-reset-tokens`, `retry-after` (seconds, only on 429) | Parse `retry-after`; exponential backoff; cached tokens excluded from rate limits |
| **OpenAI** | `429` | `ratelimit-reset-tokens`, `ratelimit-reset-requests`, `retry-after` | Exponential backoff with jitter; tier-based TPM/RPM; Batch API for high-volume offline |
| **Together AI** | `429` / `503` | — | Reduce rate, spread bursts, exponential backoff; provisioned throughput for committed capacity |
| **Anthropic** | `429` | `anthropic-ratelimit-tokens-remaining`, `anthropic-ratelimit-requests-remaining`, `retry-after` | (verify on platform.claude.com) |
| **Google Gemini** | `429` | — | (verify on aistudio.google.com) |

Generic retry algorithm (gateway-level):
```
attempt = 0
while attempt < maxRetries:
  try: return provider.chat(request)
  catch err:
    if err.isFatal: throw
    if err.isRateLimit and err.retryAfterMs: sleep(err.retryAfterMs)
    else: sleep(min(base * 2^attempt + jitter, maxCap))
    attempt++
if all providers exhausted: throw last error
```

---

## 8. Structured JSON Output Enforcement Per Provider

| Provider | Mechanism | Strict mode | Notes |
|----------|-----------|-------------|-------|
| **Groq** | `response_format: {type: json_schema, json_schema: {name, strict, schema}}` | Yes (constrained decoding) on gpt-oss-20b/120b, qwen3.8-27b, muse-spark-open; best-effort elsewhere | llama-3.3-70b supports JSON Object Mode only (best-effort); streaming + tool use NOT supported with Structured Outputs |
| **OpenAI** | `response_format: {type: json_schema, json_schema: {...}}` + `tool_choice: required` | Yes (Strict mode, gpt-4o etc.) | `strict: true` requires all fields required, `additionalProperties: false`; Instructor library (TS port) for type-safe output |
| **Together** | `response_format: {type: json_object}` | Best-effort | OpenAI-compatible; validate + retry |
| **Anthropic** | `tool_choice` + XML/JSON schema in system prompt | Via tool use | (verify on platform.claude.com) |
| **Google** | `response_schema` | Yes | (verify on aistudio.google.com) |

**Instructor pattern (TypeScript):**
```ts
import { Instructor } from 'instructor';
import { openai } from './openai-client';
const client = Instructor({ client: openai, mode: 'TOOLS' });
const result = await client.chat.completions.create({
  model: 'gpt-4o',
  messages: [...],
  response_model: ProductRecommendationSchema, // Zod-like schema
});
```

For Groq llama models lacking strict structured outputs, use JSON Object Mode + Zod validation + retry on mismatch (max 3 retries).

---

## 9. Token Counting Per Provider

| Provider | Tokenizer / approach |
|----------|---------------------|
| **OpenAI** | `tiktoken` — `cl100k_base` (gpt-4o, gpt-4o-mini), `o200k_base` (newer models) |
| **Groq** | No public tokenizer published; approximate with `cl100k_base` for OpenAI-compatible models; count via `usage` field in response |
| **Together** | Count via response `usage`; model-dependent tokenizers |
| **Cohere** | Response includes `billed_units.input_tokens` / `output_tokens` (authoritative) |
| **Anthropic / Google / Mistral** | Count via response usage or provider SDK helpers (verify) |

Recommendation: use response `usage` as source of truth for billing; use local tokenizer only for pre-flight estimates and semantic-cache sizing.

---

## 10. Embedding Models (Semantic Search / Semantic Cache)

| Provider | Model | Price /1M | Use case |
|----------|-------|-----------|----------|
| OpenAI | text-embedding-3-small | $0.02 | Primary semantic cache / search |
| OpenAI | text-embedding-3-large | $0.13 | Higher-quality semantic cache |
| OpenAI | text-embedding-ada-002 | $0.10 | Legacy |
| Cohere | Embed (English/multilingual) | per token | Alternative embedding provider |
| Together | Rerank + embeddings | catalog | Reranking retrieved products |

Semantic cache design: embed user query → cosine similarity against cache index → if similarity > threshold (e.g., 0.92), return cached LLM response (skip LLM call entirely → 100% cost savings on cache hits).

---

## 11. Provider-Agnostic Frameworks & Gateway Patterns

| Framework | Role | Fit for this project |
|-----------|------|---------------------|
| **LangChain** | Orchestration, chains, agents, memory | Good for complex recommendation agents |
| **LlamaIndex** | RAG, semantic search over product catalog | Strong for product recommendation RAG |
| **Vercel AI SDK** | Streaming UI, React hooks, tool calling | Great for frontend streaming integration |
| **Instructor** | Structured/output-typed LLM responses | Essential for typed product extraction |
| **Portkey** | Managed gateway, fallback, retries, caching | Alternative to in-house gateway (managed) |
| **LiteLLM** | Unified proxy, model routing, cost tracking | Alternative gateway implementation |
| **Gateway AI** | Enterprise LLM gateway | Evaluate if enterprise features (SSO, audit) needed |

**Unified gateway pattern (recommended):** In-house TypeScript factory (§4) + gateway (§6) for full control of routing/failover/cost, with LiteLLM or Portkey as optional managed layer if operational overhead becomes too high.

---

## 12. Open Questions / Verification Needed

1. Groq llama-3.3-70b-versatile and llama-3.1-8b-instant production pricing is "ContactSales" — confirm via Groq console/limits page before committing.
2. Anthropic, Google Gemini, Mistral, Cohere, Fireworks, Perplexity pricing pages were blocked by cross-origin redirect/404 — verify per-token rates on provider pricing pages.
3. Confirm whether gpt-4-turbo and gpt-3.5-turbo (requested in scope) are still available or deprecated in favor of gpt-4o/gpt-4o-mini/gpt-4.1.
4. Groq strict Structured Outputs model list: confirm llama-3.3-70b-versatile support status before relying on constrained decoding.
5. Tokenizer for Groq/Together — verify exact tokenizer or rely on response `usage`.

---

## Sources (live-fetched)

- OpenAI pricing: https://developers.openai.com/api/docs/pricing.md
- Groq models: https://console.groq.com/docs/models.md
- Groq rate limits: https://console.groq.com/docs/rate-limits.md
- Groq structured outputs: https://console.groq.com/docs/structured-outputs.md
- Groq docs overview: https://console.groq.com/docs/overview
- Together AI serverless: https://docs.together.ai/docs/serverless/overview.md
- Together AI llms.txt index: https://docs.together.ai/llms.txt
- Cohere pricing model: https://docs.cohere.com/docs/how-does-cohere-pricing-work.md