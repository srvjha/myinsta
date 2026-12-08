import { z } from 'zod';

/**
 * Fail fast on boot. A half-configured instance of this app silently stores
 * nulls for weeks, which is the exact failure mode the brief warns about.
 */
const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');


const schema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /**
   * Dashboard login. Optional here because it falls back to IG_APP_SECRET —
   * see `resolveAppSecret` below — so there is only one secret to manage.
   */
  APP_SECRET: z.string().optional(),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 chars'),

  /**
   * Skip the login screen entirely. Intended for localhost, where typing a
   * 64-character secret to look at your own dashboard is pure friction.
   *
   * Leaving this on in a deployed instance makes the dashboard — and the
   * routes that spend AI credits — readable and callable by anyone
   * with the URL. The app renders a permanent warning banner when that is
   * the case rather than silently trusting it.
   */
  DISABLE_AUTH: bool,

  /**
   * Optional "Sign in with Google". On only when both the client ID and secret
   * are set; APP_SECRET keeps working as a fallback either way. Only the
   * addresses in ALLOWED_EMAILS (comma-separated, case-insensitive) may sign
   * in, and an empty list refuses every Google account.
   */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  ALLOWED_EMAILS: z.string().optional(),

  IG_APP_ID: z.string().optional(),
  IG_APP_SECRET: z.string().optional(),
  IG_USER_ID: z.string().optional(),
  IG_ACCESS_TOKEN: z.string().optional(),
  IG_API_VERSION: z.string().default('v22.0'),
  /**
   * The string Meta echoes back when you save the webhook Callback URL
   * (Instagram -> API setup -> Configure webhooks -> Verify token). Any value
   * you choose; the two just have to match. Unset means the webhook endpoint
   * refuses the handshake and automations run on the poll alone.
   */
  IG_WEBHOOK_VERIFY_TOKEN: z
    .string()
    .min(12, 'IG_WEBHOOK_VERIFY_TOKEN must be at least 12 chars (openssl rand -hex 16)')
    .optional(),
  /**
   * Webhook payloads are signed (X-Hub-Signature-256) with an app secret.
   * For an Instagram-Login app that is normally IG_APP_SECRET; if deliveries
   * are rejected as badly signed, put the Meta app's own secret
   * (App settings -> Basic -> App secret) here and both are accepted.
   */
  META_APP_SECRET: z.string().optional(),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  ENABLE_CLAUDE: bool,
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-5'),

  ENABLE_OPENAI: bool,
  OPENAI_API_KEY: z.string().optional(),

  /** Reel captions and hashtags carry the creator's voice, so they get the flagship model. */
  OPENAI_MODEL: z.string().default('gpt-5.4'),

  /** Optional provider override for caption generation. */
  AI_ROUTE_SCRIPT: z.enum(['gemini', 'anthropic', 'openai']).optional(),

  /**
   * Fallback video host for publishing. Instagram fetches reels from a public
   * URL; when APP_URL is not public https, files go to fal's storage instead.
   */
  FAL_KEY: z.string().optional(),
  ENABLE_FAL: bool,

  /**
   * Public origin. When it is https, Instagram fetches scheduled reels and
   * covers straight from /api/media/public on this server.
   */
  APP_URL: z.string().optional(),
  TIMEZONE: z.string().default('UTC'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export type Env = z.infer<typeof schema>;

/**
 * The dashboard password. APP_SECRET wins; otherwise the Meta app secret is
 * reused so setup needs one fewer value.
 *
 * Reusing IG_APP_SECRET does couple two things together: anything that leaks
 * the dashboard password also leaks the credential that can mint Instagram
 * tokens. Set APP_SECRET to a separate `openssl rand -hex 32` if this ever
 * runs anywhere but your own machine and Vercel account.
 */
export function resolveAppSecret(env: Env): string {
  const secret = env.APP_SECRET?.trim() || env.IG_APP_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      'No login secret. Set APP_SECRET (openssl rand -hex 32), or IG_APP_SECRET from ' +
        'the Meta app dashboard under App settings -> Basic.',
    );
  }
  return secret;
}

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;

  // A key left blank in .env arrives as '' rather than undefined, which fails
  // any enum or min-length rule. Blank means "not set", so drop those keys
  // and let the schema apply its own defaults.
  const input: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string' && value.trim() !== '') input[key] = value;
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}\n\nSee .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

/** True when the dashboard is reachable without signing in. */
export function isAuthDisabled(): boolean {
  return getEnv().DISABLE_AUTH;
}

/** Auth is off AND this is a real deployment — the dangerous combination. */
export function isPubliclyExposed(): boolean {
  const env = getEnv();
  return env.DISABLE_AUTH && env.NODE_ENV === 'production';
}

/** True when any text provider is configured, i.e. caption generation can run. */
export function isAiConfigured(): boolean {
  const flags = getFeatureFlags();
  return flags.openai || flags.gemini || flags.claude;
}

export function getFeatureFlags() {
  const env = getEnv();
  return {
    instagram: Boolean(env.IG_USER_ID && (env.IG_ACCESS_TOKEN || env.IG_APP_ID)),
    gemini: Boolean(env.GEMINI_API_KEY),
    claude: Boolean(env.ENABLE_CLAUDE && env.ANTHROPIC_API_KEY),
    openai: Boolean(env.ENABLE_OPENAI && env.OPENAI_API_KEY),
    fal: Boolean(env.ENABLE_FAL && env.FAL_KEY),
  } as const;
}

/**
 * APP_URL's origin, whatever its protocol (localhost included), or null when
 * unset or malformed. OAuth redirect URIs are built from it so they match
 * what is registered with Google and Meta exactly.
 */
export function getAppOrigin(): string | null {
  const raw = getEnv().APP_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/** Google sign-in settings, or null when it is not configured. */
export function getGoogleAuthConfig() {
  const env = getEnv();
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, allowedEmailsRaw: env.ALLOWED_EMAILS ?? '' };
}

/**
 * APP_URL without a trailing slash, but only when it is public https —
 * the one case where Instagram can fetch media from this server directly.
 * Localhost and plain http return null.
 */
export function getPublicOrigin(): string | null {
  const raw = getEnv().APP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}
