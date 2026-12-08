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
import { LONG_LIVED_SECONDS, installToken } from '../src/lib/ig/connect';
import { exchangeForLongLived } from '../src/lib/ig/token';

// The in-app "Connect Instagram" button on Settings does all of this without a
// token to paste; this script stays for headless setups and for re-installing
// a token generated in the Meta dashboard.

const args = process.argv.slice(2);
const token = args.find((a) => !a.startsWith('--'));
const storeOnly = args.includes('--store');

if (!token) {
  console.error('Usage: pnpm ig:token <token> [--store]');
  process.exit(1);
}

let accessToken = token;
let expiresIn: number | null = null;

if (!storeOnly) {
  const result = await exchangeForLongLived(token);
  accessToken = result.accessToken;
  expiresIn = result.expiresIn;
  console.log(`Exchanged for a long-lived token (expires in ${expiresIn ?? '?'}s).`);
} else {
  // 60 days is the documented lifetime of a dashboard-generated token.
  expiresIn = LONG_LIVED_SECONDS;
}

let account: Awaited<ReturnType<typeof installToken>>;
try {
  account = await installToken({ accessToken, expiresInSeconds: expiresIn });
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

console.log(`Stored token for @${account.username} (IG_USER_ID=${account.igUserId}).`);
console.log('Add this to .env so the CLI scripts can reach the account:');
console.log(`  IG_USER_ID=${account.igUserId}`);
console.log('Next: pnpm ig:probe');
process.exit(0);
