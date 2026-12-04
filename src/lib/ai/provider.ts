import 'server-only';
import { getEnv, getFeatureFlags } from '@/lib/env';

/** Only reel captions generate through here now; they carry the creator's voice. */
export type GeneratePurpose = 'script';
export type ProviderName = 'gemini' | 'anthropic' | 'openai';

export type GenerateOptions = {
  system?: string;
  /** Ask the provider for strict JSON. Validation still happens on our side. */
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  /** Routing hint. Quality-critical purposes prefer a paid model when enabled. */
  purpose?: GeneratePurpose;
  /** Force a provider, ignoring routing. Used by the model comparison view. */
  provider?: ProviderName;
  /** Force a specific model, ignoring the tier for this purpose. */
  model?: string;
};

export type GenerateResult = {
  text: string;
  model: string;
  provider: ProviderName;
};

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

export function availableProviders(): ProviderName[] {
  const flags = getFeatureFlags();
  const list: ProviderName[] = [];
  if (flags.gemini) list.push('gemini');
  if (flags.openai) list.push('openai');
  if (flags.claude) list.push('anthropic');
  return list;
}

function pickProvider(opts: GenerateOptions): ProviderName | null {
  const available = availableProviders();
  if (available.length === 0) return null;

  // An explicit request wins, but only if that provider is actually configured.
  if (opts.provider && available.includes(opts.provider)) return opts.provider;

  const override = getEnv().AI_ROUTE_SCRIPT;
  if (override && available.includes(override)) return override;

  if (opts.purpose === 'script') {
    // Paid models first for these, in order of voice fidelity.
    for (const candidate of ['anthropic', 'openai', 'gemini'] as const) {
      if (available.includes(candidate)) return candidate;
    }
  }

  // Everything else: cheapest capable provider first.
  for (const candidate of ['gemini', 'openai', 'anthropic'] as const) {
    if (available.includes(candidate)) return candidate;
  }
  return available[0];
}

/**
 * The single interface the whole app generates through, so swapping or adding
 * a provider is a one-file change.
 */
export async function generate(
  prompt: string,
  opts: GenerateOptions = {},
): Promise<GenerateResult> {
  const provider = pickProvider(opts);
  if (!provider) {
    throw new AiUnavailableError(
      'No AI provider configured. Set GEMINI_API_KEY, or ENABLE_OPENAI with OPENAI_API_KEY, ' +
        'or ENABLE_CLAUDE with ANTHROPIC_API_KEY.',
    );
  }

  if (provider === 'anthropic') return generateAnthropic(prompt, opts);
  if (provider === 'openai') return generateOpenai(prompt, opts);
  return generateGemini(prompt, opts);
}

async function generateGemini(prompt: string, opts: GenerateOptions): Promise<GenerateResult> {
  const env = getEnv();
  const { GoogleGenAI } = await import('@google/genai');
  const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY! });

  const res = await client.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction: opts.system,
      temperature: opts.temperature ?? 0.7,
      maxOutputTokens: opts.maxOutputTokens ?? 8192,
      ...(opts.json ? { responseMimeType: 'application/json' } : {}),
    },
  });

  return { text: res.text ?? '', model: env.GEMINI_MODEL, provider: 'gemini' };
}

async function generateAnthropic(prompt: string, opts: GenerateOptions): Promise<GenerateResult> {
  const env = getEnv();
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY! });

  const res = await client.messages.create({
    model: env.ANTHROPIC_MODEL,
    max_tokens: opts.maxOutputTokens ?? 8192,
    temperature: opts.temperature ?? 0.7,
    system: opts.json
      ? `${opts.system ?? ''}\n\nRespond with a single JSON object and nothing else. No markdown fences.`.trim()
      : opts.system,
    messages: [{ role: 'user', content: prompt }],
  });

  const text = res.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
    .trim();

  return { text, model: env.ANTHROPIC_MODEL, provider: 'anthropic' };
}

async function generateOpenai(prompt: string, opts: GenerateOptions): Promise<GenerateResult> {
  const env = getEnv();
  const { default: OpenAI } = await import('openai');
  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY! });

  // Captions carry the creator's voice, so they run on the quality model.
  const model = opts.model ?? env.OPENAI_MODEL;

  const res = await client.chat.completions.create({
    model,
    // `response_format: json_object` requires the word JSON in the prompt,
    // which every JSON caller here already includes via its schema block.
    ...(opts.json ? { response_format: { type: 'json_object' as const } } : {}),
    temperature: opts.temperature ?? 0.7,
    max_completion_tokens: opts.maxOutputTokens ?? 8192,
    messages: [
      ...(opts.system ? [{ role: 'system' as const, content: opts.system }] : []),
      { role: 'user' as const, content: prompt },
    ],
  });

  return {
    text: res.choices[0]?.message?.content ?? '',
    model,
    provider: 'openai',
  };
}

/** Models still fence JSON sometimes, whatever the response format says. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.search(/[{[]/);
    const end = Math.max(unfenced.lastIndexOf('}'), unfenced.lastIndexOf(']'));
    if (start === -1 || end <= start) {
      throw new Error(`Model did not return JSON. First 200 chars: ${unfenced.slice(0, 200)}`);
    }
    return JSON.parse(unfenced.slice(start, end + 1));
  }
}
