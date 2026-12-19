"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LLMGateway = void 0;
class LLMGateway {
    providers;
    order;
    circuits = new Map();
    maxFailures;
    cooldownMs;
    halfOpenMaxCalls;
    maxRetriesPerProvider;
    baseBackoffMs;
    maxBackoffMs;
    costBudgetCents;
    constructor(opts) {
        this.providers = opts.providers;
        this.order = opts.providerOrder ?? [...opts.providers.keys()];
        this.maxFailures = opts.maxFailures ?? 5;
        this.cooldownMs = opts.cooldownMs ?? 60_000;
        this.halfOpenMaxCalls = opts.halfOpenMaxCalls ?? 2;
        this.maxRetriesPerProvider = opts.maxRetriesPerProvider ?? 1;
        this.baseBackoffMs = opts.baseBackoffMs ?? 500;
        this.maxBackoffMs = opts.maxBackoffMs ?? 8000;
        this.costBudgetCents = opts.costBudgetCents;
        for (const p of this.providers.values()) {
            this.circuits.set(p.name, {
                failures: 0,
                cooldownUntil: 0,
                halfOpen: false,
                halfOpenCalls: 0,
            });
        }
    }
    /* ------------------------------------------------------------
       chat — try providers in order, failover on transient errors
    ------------------------------------------------------------ */
    async chat(request) {
        const order = this.selectProviderOrder(request);
        let lastError = null;
        for (const provider of order) {
            if (!this.isProviderAllowed(provider.name))
                continue;
            let attempts = 0;
            while (attempts <= this.maxRetriesPerProvider) {
                attempts++;
                try {
                    const res = request.stream
                        ? await this.collectStream(provider, request)
                        : await provider.chat(request);
                    // Cost gate (pre-flight estimate using returned usage)
                    if (this.costBudgetCents != null) {
                        const est = provider.estimateCost(res.usage.inputTokens, res.usage.outputTokens, res.model);
                        const costCents = est * 100;
                        if (costCents > this.costBudgetCents) {
                            // Still return but mark via metadata? We throw to force cheaper routing.
                            const err = new Error(`Estimated cost ${costCents.toFixed(2)}¢ exceeds budget ${this.costBudgetCents}¢`);
                            err.provider = provider.name;
                            err.statusCode = 402;
                            err.isFatal = true;
                            err.isTransient = false;
                            err.isRateLimit = false;
                            throw err;
                        }
                    }
                    this.recordSuccess(provider.name);
                    return res;
                }
                catch (err) {
                    lastError = this.normalizeError(err, provider.name);
                    // Fatal errors (400/401/403) — don't retry same provider, but may failover
                    if (lastError.isFatal && !lastError.isRateLimit) {
                        this.recordFailure(provider.name, lastError);
                        break;
                    }
                    this.recordFailure(provider.name, lastError);
                    // Respect retry-after for rate limits
                    if (lastError.retryAfterMs) {
                        await this.sleep(lastError.retryAfterMs);
                    }
                    else if (attempts <= this.maxRetriesPerProvider) {
                        await this.sleep(this.backoff(attempts - 1));
                    }
                    // If transient and we have retries left, retry same provider; else fallthrough to next provider
                    if (attempts <= this.maxRetriesPerProvider && lastError.isTransient) {
                        continue;
                    }
                    break; // move to next provider
                }
            }
        }
        throw lastError ?? new Error('All providers failed');
    }
    /* ------------------------------------------------------------
       stream — return async iterator from first healthy provider
    ------------------------------------------------------------ */
    async *stream(request) {
        const order = this.selectProviderOrder(request);
        let lastError = null;
        for (const provider of order) {
            if (!this.isProviderAllowed(provider.name))
                continue;
            try {
                yield* provider.stream(request);
                this.recordSuccess(provider.name);
                return;
            }
            catch (err) {
                lastError = this.normalizeError(err, provider.name);
                this.recordFailure(provider.name, lastError);
                if (!lastError.isTransient)
                    break;
            }
        }
        throw lastError ?? new Error('All providers failed');
    }
    /* ------------------------------------------------------------
       Health
    ------------------------------------------------------------ */
    async healthCheckAll() {
        return Promise.all([...this.providers.values()].map((p) => p.health()));
    }
    getProviderHealth(name) {
        return this.providers.get(name)?.health();
    }
    getCircuitState(name) {
        return this.circuits.get(name);
    }
    /* ------------------------------------------------------------
       Internals
    ------------------------------------------------------------ */
    selectProviderOrder(_request) {
        const preferred = _request.provider
            ? [this.providers.get(_request.provider)].filter(Boolean)
            : [];
        const rest = this.order.filter((n) => n !== _request.provider);
        // Sort rest by circuit health: healthy first
        const sorted = [...rest].sort((a, b) => {
            const ca = this.circuits.get(a);
            const cb = this.circuits.get(b);
            const ha = Date.now() < (ca.cooldownUntil ?? 0) && !ca.halfOpen ? 1 : 0;
            const hb = Date.now() < (cb.cooldownUntil ?? 0) && !cb.halfOpen ? 1 : 0;
            return ha - hb;
        });
        return [...preferred, ...sorted.map((n) => this.providers.get(n)).filter(Boolean)];
    }
    isProviderAllowed(name) {
        const c = this.circuits.get(name);
        if (!c)
            return true;
        if (Date.now() < (c.cooldownUntil ?? 0) && !c.halfOpen)
            return false;
        if (c.halfOpen && c.halfOpenCalls >= this.halfOpenMaxCalls)
            return false;
        return true;
    }
    recordSuccess(name) {
        const c = this.circuits.get(name);
        if (!c)
            return;
        c.failures = 0;
        c.cooldownUntil = 0;
        c.halfOpen = false;
        c.halfOpenCalls = 0;
    }
    recordFailure(name, err) {
        const c = this.circuits.get(name);
        if (!c)
            return;
        c.failures++;
        if (c.failures >= this.maxFailures) {
            c.cooldownUntil = Date.now() + this.cooldownMs;
            c.halfOpen = false;
            c.halfOpenCalls = 0;
        }
        else if (c.failures >= Math.ceil(this.maxFailures / 2)) {
            c.halfOpen = true;
            c.halfOpenCalls = 0;
        }
    }
    normalizeError(err, name) {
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
        e.provider = name;
        e.statusCode = statusCode;
        e.retryAfterMs = retryAfterMs;
        e.isRateLimit = isRateLimit;
        e.isTransient = isTransient;
        e.isFatal = isFatal;
        return e;
    }
    async collectStream(provider, request) {
        const chunks = [];
        let last;
        for await (const chunk of provider.stream(request)) {
            chunks.push(chunk.text);
            last = chunk;
        }
        return {
            text: chunks.join(''),
            model: last?.model ?? '',
            provider: last?.provider ?? 'groq',
            usage: { inputTokens: 0, outputTokens: 0 },
            latencyMs: last?.latencyMs ?? 0,
            finishReason: last?.finishReason ?? 'stop',
            raw: last?.raw,
        };
    }
    backoff(attempt) {
        const ms = Math.min(this.baseBackoffMs * 2 ** attempt, this.maxBackoffMs);
        const jitter = Math.random() * ms * 0.2;
        return ms + jitter;
    }
    sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}
exports.LLMGateway = LLMGateway;
//# sourceMappingURL=gateway.js.map