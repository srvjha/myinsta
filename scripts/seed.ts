/**
 * Seeds nine demo reels and a 30-day account baseline (synthetic numbers),
 * so the app is inspectable before Instagram is connected.
 *
 * Seeded rows use ids prefixed `seed-` and can be removed with:
 *   pnpm db:seed --clear
 *
 * Usage: pnpm db:seed
 */
import { eq, like } from 'drizzle-orm';
import { db } from '../src/lib/db';
import {
  accountSnapshots,
  experimentTags,
  media,
  mediaSnapshots,
} from '../src/lib/db/schema';
import { recomputeBaselines } from '../src/lib/metrics/medians';
import { DEFAULT_VOICE, saveVoiceProfile } from '../src/lib/ai/voice';

const SEED_PREFIX = 'seed-';

/**
 * Demo reels. Reach is derived
 * from views with a 1.7 replay ratio — clearly a
 * derivation, not a measurement, and the seed marks these rows accordingly.
 */
const REPLAY_RATIO = 1.7;

type SeedReel = {
  slug: string;
  topic: string;
  views: number;
  accountsEngaged: number;
  durationSeconds: number;
  cluster: string;
  hookType: string;
  framing: string;
  firstFrameStyle: string;
  ctaType: string;
  daysAgo: number;
  note?: string;
};

const REELS: SeedReel[] = [
  {
    slug: 'http-vs-https',
    topic: 'HTTP vs HTTPS',
    views: 1200,
    accountsEngaged: 80,
    durationSeconds: 52,
    cluster: 'networking',
    hookType: 'comparison',
    framing: 'x-vs-y',
    firstFrameStyle: 'text-card',
    ctaType: 'save',
    daysAgo: 6,
  },
  {
    slug: 'how-dns-works',
    topic: 'How DNS Works',
    views: 2000,
    accountsEngaged: 120,
    durationSeconds: 48,
    cluster: 'networking',
    hookType: 'question',
    framing: 'how-it-works',
    firstFrameStyle: 'text-card',
    ctaType: 'save',
    daysAgo: 11,
  },
  {
    slug: 'reverse-proxy',
    topic: 'What is a Reverse Proxy',
    views: 900,
    accountsEngaged: 50,
    durationSeconds: 55,
    cluster: 'networking',
    hookType: 'question',
    framing: 'why-it-exists',
    firstFrameStyle: 'diagram',
    ctaType: 'save',
    daysAgo: 17,
  },
  {
    slug: 'type-google-and-enter',
    topic: 'Type google.com and press Enter',
    views: 1600,
    accountsEngaged: 90,
    durationSeconds: 58,
    cluster: 'networking',
    hookType: 'pattern-interrupt',
    framing: 'how-it-works',
    firstFrameStyle: 'face',
    ctaType: 'save',
    daysAgo: 23,
  },
  {
    slug: 'ctrl-z-meme',
    topic: 'ctrl+z meme',
    views: 2400,
    accountsEngaged: 140,
    durationSeconds: 22,
    cluster: 'personal',
    hookType: 'pattern-interrupt',
    framing: 'single-concept',
    firstFrameStyle: 'face',
    ctaType: 'none',
    daysAgo: 28,
    note: 'Non-technical. High reach, low intent. Do not group with the explainers.',
  },
  {
    slug: 'why-redis',
    topic: 'Why do we need Redis',
    views: 1000,
    accountsEngaged: 60,
    durationSeconds: 54,
    cluster: 'databases',
    hookType: 'question',
    framing: 'why-it-exists',
    firstFrameStyle: 'text-card',
    ctaType: 'save',
    daysAgo: 33,
  },
  {
    slug: 'cap-theorem',
    topic: 'CAP Theorem',
    views: 600,
    accountsEngaged: 40,
    durationSeconds: 60,
    cluster: 'distsys',
    hookType: 'question',
    framing: 'single-concept',
    firstFrameStyle: 'diagram',
    ctaType: 'save',
    daysAgo: 39,
    note: 'Low reach, high intent — 8.5% engagement.',
  },
  {
    slug: 'cdn',
    topic: 'CDN',
    views: 500,
    accountsEngaged: 30,
    durationSeconds: 47,
    cluster: 'networking',
    hookType: 'question',
    framing: 'how-it-works',
    firstFrameStyle: 'diagram',
    ctaType: 'save',
    daysAgo: 45,
  },
  {
    slug: 'thundering-herd',
    topic: 'Thundering Herd',
    views: 400,
    accountsEngaged: 25,
    durationSeconds: 56,
    cluster: 'distsys',
    hookType: 'failure-story',
    framing: 'why-it-exists',
    firstFrameStyle: 'diagram',
    ctaType: 'save',
    daysAgo: 51,
  },
];

const DAY = 86_400_000;

function jitter(base: number, factor: number) {
  return Math.max(0, Math.round(base * factor));
}

async function clear() {
  await db.delete(mediaSnapshots).where(like(mediaSnapshots.mediaId, `${SEED_PREFIX}%`));
  await db.delete(experimentTags).where(like(experimentTags.mediaId, `${SEED_PREFIX}%`));
  await db.delete(media).where(like(media.id, `${SEED_PREFIX}%`));
  // Collected rows are never touched, only the sample ones.
  const removed = await db
    .delete(accountSnapshots)
    .where(eq(accountSnapshots.source, 'seed'))
    .returning({ id: accountSnapshots.id });
  await recomputeBaselines();
  console.log(`Cleared seeded rows, including ${removed.length} account snapshots.`);
}

async function seed() {
  const now = Date.now();

  for (const reel of REELS) {
    const id = `${SEED_PREFIX}${reel.slug}`;
    const publishedAt = new Date(now - reel.daysAgo * DAY);
    const reach = Math.round(reel.views / REPLAY_RATIO);

    await db
      .insert(media)
      .values({
        id,
        mediaType: 'VIDEO',
        mediaProductType: 'REELS',
        caption: `${reel.topic} — demo data.${reel.note ? ` ${reel.note}` : ''}`,
        permalink: 'https://www.instagram.com/your.account/',
        durationSeconds: String(reel.durationSeconds),
        publishedAt,
      })
      .onConflictDoNothing();

    // A plausible velocity curve so the charts and the 1h/24h ratio render.
    // Shape only: synthetic final totals, spread over checkpoints.
    const checkpoints: [number, number][] = [
      [1, 0.18],
      [6, 0.42],
      [24, 0.71],
      [72, 0.92],
      [reel.daysAgo * 24, 1],
    ];

    for (const [hours, share] of checkpoints) {
      if (hours > reel.daysAgo * 24) continue;
      const views = jitter(reel.views, share);
      const stepReach = jitter(reach, share);
      const engaged = jitter(reel.accountsEngaged, share);

      await db
        .insert(mediaSnapshots)
        .values({
          mediaId: id,
          capturedAt: new Date(publishedAt.getTime() + hours * 3_600_000),
          hoursSincePost: String(hours),
          views,
          reach: stepReach,
          likes: Math.round(engaged * 0.62),
          comments: Math.round(engaged * 0.08),
          shares: Math.round(engaged * 0.16),
          saved: Math.round(engaged * 0.22),
          reposts: 0,
          totalInteractions: Math.round(engaged * 3.48),
          skipRate: String((0.24 + (reel.durationSeconds - 40) * 0.004).toFixed(3)),
          avgWatchTimeS: String((reel.durationSeconds * 0.46).toFixed(2)),
          totalWatchTimeS: String((reel.durationSeconds * 0.46 * views).toFixed(0)),
        })
        .onConflictDoNothing();
    }

    await db
      .insert(experimentTags)
      .values({
        mediaId: id,
        topicCluster: reel.cluster,
        topic: reel.topic,
        hookType: reel.hookType,
        framing: reel.framing,
        format: 'talking-head',
        ctaType: reel.ctaType,
        languageMix: 'english',
        hasOnScreenText: true,
        firstFrameStyle: reel.firstFrameStyle,
        audienceTarget: 'general',
        notes: reel.note ?? null,
      })
      .onConflictDoNothing();
  }

  // 30 days of account snapshots interpolated to synthetic 30-day totals.
  const BASELINE = {
    views: 12_000,
    viewers: 7_000,
    interactions: 1_000,
    accountsEngaged: 300,
    profileVisits: 200,
    followersEnd: 150,
  };

  for (let day = 29; day >= 0; day -= 1) {
    const capturedAt = new Date(now - day * DAY);
    const wobble = 0.85 + ((day * 37) % 30) / 100;
    await db
      .insert(accountSnapshots)
      .values({
        capturedAt,
        followerCount: Math.round(BASELINE.followersEnd - day * 0.5),
        views: jitter(BASELINE.views / 30, wobble),
        reach: jitter(BASELINE.viewers / 30, wobble),
        accountsEngaged: jitter(BASELINE.accountsEngaged / 30, wobble),
        totalInteractions: jitter(BASELINE.interactions / 30, wobble),
        profileLinksTaps: jitter(BASELINE.profileVisits / 30, wobble),
        source: 'seed',
      })
      .onConflictDoNothing();
  }

  await saveVoiceProfile(DEFAULT_VOICE);
  const written = await recomputeBaselines();

  console.log(`Seeded ${REELS.length} reels, 30 account snapshots, ${written} baseline rows.`);
  console.log('Note: reach and velocity checkpoints are derived, not measured. See scripts/seed.ts.');
}

const shouldClear = process.argv.includes('--clear');

await (shouldClear ? clear() : seed());
process.exit(0);
