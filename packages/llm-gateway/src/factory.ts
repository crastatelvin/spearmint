import { GroqProvider } from './providers/groq';
import { OpenAIProvider } from './providers/openai';
import { TogetherProvider } from './providers/together';
import type { LLMProvider, ProviderName } from '@spearmint/shared';

export type ProviderConstructorOptions = {
  apiKey: string;
  baseURL?: string;
};

const providerConstructors: Record<ProviderName, (opts: ProviderConstructorOptions) => LLMProvider> = {
  groq: (opts) => new GroqProvider(opts),
  openai: (opts) => new OpenAIProvider(opts),
  together: (opts) => new TogetherProvider(opts),
};

export function createProvider(
  name: ProviderName,
  opts: ProviderConstructorOptions
): LLMProvider {
  const ctor = providerConstructors[name];
  if (!ctor) {
    throw new Error(`Unsupported provider: ${name}`);
  }
  return ctor(opts);
}

export function createProviders(
  names: ProviderName[],
  opts: Record<ProviderName, ProviderConstructorOptions>
): Map<ProviderName, LLMProvider> {
  const map = new Map<ProviderName, LLMProvider>();
  for (const n of names) {
    const o = opts[n];
    if (!o) {
      throw new Error(`Missing options for provider: ${n}`);
    }
    map.set(n, createProvider(n, o));
  }
  return map;
}

export const DEFAULT_PROVIDER_ORDER: ProviderName[] = ['groq', 'openai', 'together'];
