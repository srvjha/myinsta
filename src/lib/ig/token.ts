import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { igTokens } from '@/lib/db/schema';
import { getEnv } from '@/lib/env';
import { IgError } from './client';

const REFRESH_WINDOW_DAYS = 10;

export type TokenState = {
  accessToken: string;
  igUserId: string;
  expiresAt: Date | null;
  lastRefreshedAt: Date | null;
  lastError: string | null;
  /** Days until expiry, null when unknown. */
  daysRemaining: number | null;
  source: 'db' | 'env';
};

function daysUntil(date: Date | null): number | null {
  if (!date) return null;
  return Math.round((date.getTime() - Date.now()) / 86_400_000);
}

/**
 * The stored token wins over the env var, because the refresh job rewrites
 * the stored one and the env var goes stale after the first refresh.
 */
export async function getTokenState(): Promise<TokenState | null> {
  const env = getEnv();
  const [row] = await db.select().from(igTokens).where(eq(igTokens.id, 1)).limit(1);

  if (row?.accessToken) {
    return {
      accessToken: row.accessToken,
      igUserId: row.igUserId ?? env.IG_USER_ID ?? '',
      expiresAt: row.expiresAt,
      lastRefreshedAt: row.lastRefreshedAt,
      lastError: row.lastError,
      daysRemaining: daysUntil(row.expiresAt),
      source: 'db',
    };
  }

  if (env.IG_ACCESS_TOKEN && env.IG_USER_ID) {
    return {
      accessToken: env.IG_ACCESS_TOKEN,
      igUserId: env.IG_USER_ID,
      expiresAt: null,
      lastRefreshedAt: null,
      lastError: null,
      daysRemaining: null,
      source: 'env',
    };
  }

  return null;
}

/**
 * The hot path (every webhook, every send) reads the token, so it is kept in
 * memory for a minute instead of costing a database round trip per event.
 * Writes on this instance drop it at once; a refresh on another instance is
 * picked up within the minute, and the old token stays valid meanwhile.
 */
const TOKEN_CACHE_MS = 60_000;
let tokenCache: { state: TokenState; at: number } | null = null;

export function forgetCachedToken() {
  tokenCache = null;
}

export async function requireToken(): Promise<TokenState> {
  if (tokenCache && Date.now() - tokenCache.at < TOKEN_CACHE_MS) return tokenCache.state;
  const state = await getTokenState();
  if (!state) {
    throw new Error(
      'No Instagram access token. Set IG_ACCESS_TOKEN and IG_USER_ID, or run `pnpm ig:token`.',
    );
  }
  tokenCache = { state, at: Date.now() };
  return state;
}

export async function storeToken(input: {
  accessToken: string;
  igUserId?: string;
  expiresInSeconds?: number;
  error?: string | null;
}) {
  forgetCachedToken();
  const expiresAt = input.expiresInSeconds
    ? new Date(Date.now() + input.expiresInSeconds * 1000)
    : null;

  await db
    .insert(igTokens)
    .values({
      id: 1,
      accessToken: input.accessToken,
      igUserId: input.igUserId,
      expiresAt,
      lastRefreshedAt: new Date(),
      lastError: input.error ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: igTokens.id,
      set: {
        accessToken: input.accessToken,
        ...(input.igUserId ? { igUserId: input.igUserId } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        lastRefreshedAt: new Date(),
        lastError: input.error ?? null,
        updatedAt: new Date(),
      },
    });
}

async function recordFailure(message: string) {
  forgetCachedToken();
  await db
    .update(igTokens)
    .set({ lastError: message, updatedAt: new Date() })
    .where(eq(igTokens.id, 1));
}

/**
 * Long-lived tokens expire after 60 days. Refresh weekly and rewrite the
 * stored copy. A failure is recorded so the dashboard can shout about it —
 * silent token death is how tools like this rot.
 */
export async function refreshToken(opts: { force?: boolean } = {}) {
  const state = await getTokenState();
  if (!state) return { refreshed: false, reason: 'no-token' as const };

  if (!opts.force && state.daysRemaining !== null && state.daysRemaining > REFRESH_WINDOW_DAYS) {
    return { refreshed: false, reason: 'not-due' as const, daysRemaining: state.daysRemaining };
  }

  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', state.accessToken);

  const res = await fetch(url, { cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };

  if (!res.ok || !body.access_token) {
    const message = body.error?.message ?? `Token refresh failed (${res.status})`;
    await recordFailure(message);
    throw new IgError(message, res.status);
  }

  await storeToken({
    accessToken: body.access_token,
    igUserId: state.igUserId,
    expiresInSeconds: body.expires_in,
    error: null,
  });

  return {
    refreshed: true as const,
    expiresInDays: body.expires_in ? Math.round(body.expires_in / 86_400) : null,
  };
}

/** Exchange a short-lived token for a 60-day one. Used once, at setup. */
export async function exchangeForLongLived(shortLivedToken: string) {
  const env = getEnv();
  if (!env.IG_APP_SECRET) throw new Error('IG_APP_SECRET is required to exchange a token.');

  const url = new URL('https://graph.instagram.com/access_token');
  url.searchParams.set('grant_type', 'ig_exchange_token');
  url.searchParams.set('client_secret', env.IG_APP_SECRET);
  url.searchParams.set('access_token', shortLivedToken);

  const res = await fetch(url, { cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };
  if (!res.ok || !body.access_token) {
    throw new IgError(body.error?.message ?? `Token exchange failed (${res.status})`, res.status);
  }
  return { accessToken: body.access_token, expiresIn: body.expires_in ?? null };
}

export function tokenBannerLevel(state: TokenState | null): 'missing' | 'error' | 'warn' | 'ok' {
  if (!state) return 'missing';
  if (state.lastError) return 'error';
  if (state.daysRemaining !== null && state.daysRemaining <= REFRESH_WINDOW_DAYS) return 'warn';
  return 'ok';
}
