import { LLMProvider, LLMRequest, LLMResponse, LLMError, ProviderName, ProviderHealth } from '@spearmint/shared';

interface CircuitState {
  failures: number;
  cooldownUntil: number;
  halfOpen: boolean;
  halfOpenCalls: number;
}

interface GatewayOptions {
  providers: Map<ProviderName, LLMProvider>;
  providerOrder?: ProviderName[];
  maxFailures?: number;
  cooldownMs?: number;
  halfOpenMaxCalls?: number;
  maxRetriesPerProvider?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  costBudgetCents?: number; // per-request cost gate (applies when metadata.tenantPlan known)
}

export class LLMGateway {
  private providers: Map<ProviderName, LLMProvider>;
  private order: ProviderName[];
  private circuits: Map<ProviderName, CircuitState> = new Map();

  private readonly maxFailures: number;
  private readonly cooldownMs: number;
  private readonly halfOpenMaxCalls: number;
  private readonly maxRetriesPerProvider: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly costBudgetCents?: number;

  constructor(opts: GatewayOptions) {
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

  async chat(request: LLMRequest): Promise<LLMResponse> {
    const order = this.selectProviderOrder(request);
    let lastError: LLMError | null = null;

    for (const provider of order) {
      if (!this.isProviderAllowed(provider.name)) continue;

      let attempts = 0;
      while (attempts <= this.maxRetriesPerProvider) {
        attempts++;
        try {
          const res = request.stream
            ? await this.collectStream(provider, request)
            : await provider.chat(request);

          // Cost gate (pre-flight estimate using returned usage)
          if (this.costBudgetCents != null) {
            const est = provider.estimateCost(
              res.usage.inputTokens,
              res.usage.outputTokens,
              res.model
            );
            const costCents = est * 100;
            if (costCents > this.costBudgetCents) {
              // Still return but mark via metadata? We throw to force cheaper routing.
              const err = new Error(
                `Estimated cost ${costCents.toFixed(2)}¢ exceeds budget ${this.costBudgetCents}¢`
              ) as LLMError;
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
        } catch (err) {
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
          } else if (attempts <= this.maxRetriesPerProvider) {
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

  async *stream(request: LLMRequest): AsyncIterable<LLMResponse> {
    const order = this.selectProviderOrder(request);
    let lastError: LLMError | null = null;

    for (const provider of order) {
      if (!this.isProviderAllowed(provider.name)) continue;
      try {
        yield* provider.stream(request);
        this.recordSuccess(provider.name);
        return;
      } catch (err) {
        lastError = this.normalizeError(err, provider.name);
        this.recordFailure(provider.name, lastError);
        if (!lastError.isTransient) break;
      }
    }
    throw lastError ?? new Error('All providers failed');
  }

  /* ------------------------------------------------------------
     Health
  ------------------------------------------------------------ */

  async healthCheckAll(): Promise<ProviderHealth[]> {
    return Promise.all([...this.providers.values()].map((p) => p.health()));
  }

  getProviderHealth(name: ProviderName): ProviderHealth | undefined {
    return this.providers.get(name)?.health();
  }

  getCircuitState(name: ProviderName): CircuitState | undefined {
    return this.circuits.get(name);
  }

  /* ------------------------------------------------------------
     Internals
  ------------------------------------------------------------ */

  private selectProviderOrder(_request: LLMRequest): LLMProvider[] {
    const preferred = _request.provider
      ? [this.providers.get(_request.provider)!].filter(Boolean)
      : [];
    const rest = this.order.filter((n) => n !== _request.provider);
    // Sort rest by circuit health: healthy first
    const sorted = [...rest].sort((a, b) => {
      const ca = this.circuits.get(a)!;
      const cb = this.circuits.get(b)!;
      const ha = Date.now() < (ca.cooldownUntil ?? 0) && !ca.halfOpen ? 1 : 0;
      const hb = Date.now() < (cb.cooldownUntil ?? 0) && !cb.halfOpen ? 1 : 0;
      return ha - hb;
    });
    return [...preferred, ...sorted.map((n) => this.providers.get(n)).filter(Boolean)] as LLMProvider[];
  }

  private isProviderAllowed(name: ProviderName): boolean {
    const c = this.circuits.get(name);
    if (!c) return true;
    if (Date.now() < (c.cooldownUntil ?? 0) && !c.halfOpen) return false;
    if (c.halfOpen && c.halfOpenCalls >= this.halfOpenMaxCalls) return false;
    return true;
  }

  private recordSuccess(name: ProviderName): void {
    const c = this.circuits.get(name);
    if (!c) return;
    c.failures = 0;
    c.cooldownUntil = 0;
    c.halfOpen = false;
    c.halfOpenCalls = 0;
  }

  private recordFailure(name: ProviderName, err: LLMError): void {
    const c = this.circuits.get(name);
    if (!c) return;
    c.failures++;
    if (c.failures >= this.maxFailures) {
      c.cooldownUntil = Date.now() + this.cooldownMs;
      c.halfOpen = false;
      c.halfOpenCalls = 0;
    } else if (c.failures >= Math.ceil(this.maxFailures / 2)) {
      c.halfOpen = true;
      c.halfOpenCalls = 0;
    }
  }

  private normalizeError(err: unknown, name: ProviderName): LLMError {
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
    const isFatal = statusCode === 400 || statusCode === 401 || statusCode === 403;

    const e = new Error(
      (err as Error)?.message ?? String(err)
    ) as LLMError;
    e.provider = name;
    e.statusCode = statusCode;
    e.retryAfterMs = retryAfterMs;
    e.isRateLimit = isRateLimit;
    e.isTransient = isTransient;
    e.isFatal = isFatal;
    return e;
  }

  private async collectStream(
    provider: LLMProvider,
    request: LLMRequest
  ): Promise<LLMResponse> {
    const chunks: string[] = [];
    let last: LLMResponse | undefined;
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

  private backoff(attempt: number): number {
    const ms = Math.min(this.baseBackoffMs * 2 ** attempt, this.maxBackoffMs);
    const jitter = Math.random() * ms * 0.2;
    return ms + jitter;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
