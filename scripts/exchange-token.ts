/**
 * Exchange a short-lived Instagram token for a 60-day one and store it.
 *
 *   pnpm ig:token <short-lived-token>
 *
 * If the token generated in the Meta dashboard is already long-lived, pass
 * --store to skip the exchange and just persist it:
 *
 *   pnpm ig:token <token> --store
 */
import { exchangeForLongLived, storeToken } from '../src/lib/ig/token';
import { getEnv } from '../src/lib/env';

const args = process.argv.slice(2);
const token = args.find((a) => !a.startsWith('--'));
const storeOnly = args.includes('--store');

if (!token) {
  console.error('Usage: pnpm ig:token <token> [--store]');
  process.exit(1);
}

const env = getEnv();

let accessToken = token;
let expiresIn: number | null = null;

if (!storeOnly) {
  const result = await exchangeForLongLived(token);
  accessToken = result.accessToken;
  expiresIn = result.expiresIn;
  console.log(`Exchanged for a long-lived token (expires in ${expiresIn ?? '?'}s).`);
} else {
  // 60 days is the documented lifetime of a dashboard-generated token.
  expiresIn = 60 * 86_400;
}

// Resolve the Instagram-scoped user id from the token itself, so IG_USER_ID
// never has to be looked up by hand.
const meUrl = new URL(`https://graph.instagram.com/${env.IG_API_VERSION}/me`);
meUrl.searchParams.set('fields', 'id,username');
meUrl.searchParams.set('access_token', accessToken);

const res = await fetch(meUrl);
const body = (await res.json().catch(() => ({}))) as {
  id?: string;
  username?: string;
  error?: { message?: string };
};

if (!res.ok || !body.id) {
  console.error(`Could not read the account from this token: ${body.error?.message ?? res.status}`);
  process.exit(1);
}

await storeToken({ accessToken, igUserId: body.id, expiresInSeconds: expiresIn ?? undefined });

console.log(`Stored token for @${body.username} (IG_USER_ID=${body.id}).`);
console.log('Add this to .env so the CLI scripts can reach the account:');
console.log(`  IG_USER_ID=${body.id}`);
console.log('Next: pnpm ig:probe');
process.exit(0);
