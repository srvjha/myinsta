/**
 * Probe each metric individually and persist what this account's API actually
 * returns. Run AFTER a first ingest, so the probe has real media to test
 * against, and again whenever Meta deprecates something.
 *
 *   pnpm ig:probe            # probe account + one real post per product type
 *   pnpm ig:probe --reset    # forget every stored verdict first
 */
import { and, desc, eq, not, like } from 'drizzle-orm';
import { db } from '../src/lib/db';
import { media } from '../src/lib/db/schema';
import {
  ProbeTargetError,
  probeScope,
  resetCapabilities,
  type Scope,
} from '../src/lib/ig/capabilities';
import { requireToken } from '../src/lib/ig/token';

const MARK = { supported: '✓', unsupported: '✗', indeterminate: '?' } as const;

if (process.argv.includes('--reset')) {
  await resetCapabilities();
  console.log('Cleared every stored capability verdict.\n');
}

const token = await requireToken();
let indeterminate = 0;

function report(results: Awaited<ReturnType<typeof probeScope>>) {
  for (const row of results) {
    if (row.verdict === 'indeterminate') indeterminate += 1;
    const variant = row.variant && row.variant !== 'media' ? ` [${row.variant}]` : '';
    const note = row.error ? ` — ${row.error}` : '';
    console.log(`  ${MARK[row.verdict]} ${row.metric}${variant}${note}`);
  }
}

console.log('Probing account metrics…');
report(await probeScope('account', token.accessToken, token.igUserId));

const scopes: [Scope, string][] = [
  ['media:REELS', 'REELS'],
  ['media:FEED', 'FEED'],
  ['media:STORY', 'STORY'],
];

for (const [scope, productType] of scopes) {
  // Seeded rows do not exist on Instagram, so probing against one produces a
  // 404 for every metric and would mark them all unsupported.
  const [sample] = await db
    .select({ id: media.id })
    .from(media)
    .where(and(eq(media.mediaProductType, productType), not(like(media.id, 'seed-%'))))
    .orderBy(desc(media.publishedAt))
    .limit(1);

  if (!sample) {
    console.log(
      `\nSkipping ${scope} — no real ${productType} post stored yet. Run an ingest first.`,
    );
    continue;
  }

  console.log(`\nProbing ${scope} against ${sample.id}…`);
  try {
    report(await probeScope(scope, token.accessToken, sample.id));
  } catch (e) {
    if (e instanceof ProbeTargetError) console.log(`  skipped — ${e.message}`);
    else throw e;
  }
}

console.log('\nLegend: ✓ supported, ✗ not supported, ? indeterminate (not recorded).');
if (indeterminate > 0) {
  console.log(
    `${indeterminate} metric(s) were indeterminate — the request failed for reasons unrelated to\n` +
      'the metric (bad token, missing permission, rate limit). Existing verdicts were left\n' +
      'untouched rather than overwritten, so nothing was disabled. Fix the cause and re-run.',
  );
}
console.log('The ingest requests only supported metrics, using the recorded request shape.');
process.exit(0);
