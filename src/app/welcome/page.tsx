import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  Gauge,
  LineChart,
  Lock,
  Send,
  Tags,
} from 'lucide-react';
import { PillNav } from '@/components/landing/pill-nav';
import { isAuthenticated } from '@/lib/auth';
import { getLandingStats } from '@/lib/landing-stats';
import { formatCompact, formatPercent } from '@/lib/utils';

export const metadata: Metadata = {
  // `absolute` opts out of the root layout's "%s · myinsta" template, which
  // would otherwise append the brand a second time.
  title: { absolute: 'myinsta — 50 posts of data, not 50 posts of noise' },
  description:
    'A personal Instagram tool for one creator account. Time-series metrics, tagged experiments, comment-to-DM automations and a reel publishing queue.',
};

export const dynamic = 'force-dynamic';

const PILLARS = [
  {
    Icon: LineChart,
    title: 'Collects',
    body: 'Polls the Graph API on an adaptive schedule — hourly for the first six hours, then widening to weekly — and stores everything as a time series. Velocity is the signal. A final total is not.',
    visual: 'velocity',
  },
  {
    Icon: Gauge,
    title: 'Derives',
    body: 'Sends per reach, watch-through rate, replay ratio, funnel conversion. Every one benchmarked against the median of your own comparable posts, never an industry average.',
    visual: 'delta',
  },
  {
    Icon: Tags,
    title: 'Records',
    body: 'Each post carries the one variable you changed. Without it, performance data is correlation with no independent variable, and any conclusion from it is decoration.',
    visual: 'tags',
  },
  {
    Icon: Send,
    title: 'Publishes',
    body: 'Upload a reel and its cover, get captions in your own voice with hashtags ranked by what has worked here, then queue it. Comment-to-DM automations answer the keyword it asks for.',
    visual: 'cover',
  },
] as const;

const LIMITS = [
  ['No competitor data', 'The API only returns accounts you own. Scraping breaks the terms and returns numbers you cannot trust.'],
  ['No retention curve', 'Skip rate is exposed; the per-second drop-off graph is app-only. Type those in by hand for posts worth the two minutes.'],
  ['No growth guarantee', 'It converts guesswork into recorded experiments. That is all software can do here.'],
] as const;

export default async function WelcomePage() {
  if (await isAuthenticated()) redirect('/');

  const stats = await getLandingStats().catch(() => null);

  const statCards = [
    {
      value: stats?.hasData ? String(stats.posts) : '26',
      label: 'posts tracked as time series',
      accent: false,
    },
    {
      value: stats?.views ? formatCompact(stats.views) : '13k',
      label: 'views collected, not guessed at',
      accent: true,
    },
    {
      value:
        stats?.bestSendsPerReach !== null && stats?.bestSendsPerReach !== undefined
          ? formatPercent(stats.bestSendsPerReach, 1)
          : '7.4%',
      label: 'best sends per reach — the growth signal',
      accent: false,
    },
  ];

  return (
    <div className="min-h-dvh">
      <PillNav />

      <main id="main">
        {/* ---------------- Hero ---------------- */}
        <section className="mx-auto w-full max-w-4xl px-5 pt-16 pb-14 text-center sm:pt-24">
          <p className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-raised)] px-3 py-1.5 text-xs font-medium text-[var(--fg-muted)]">
            <span className="size-1.5 rounded-full bg-[var(--good)]" aria-hidden="true" />
            Official Instagram Graph API
            <span className="text-[var(--fg-subtle)]" aria-hidden="true">
              ·
            </span>
            One account, mine
          </p>

          {/* 2.6rem would overflow "not 50 posts of noise." at 390px, so the
              base size is smaller and the hard break only applies once there
              is room for it. */}
          <h1 className="mt-7 text-[1.85rem] leading-[1.06] font-bold tracking-[-0.03em] text-balance sm:text-5xl sm:leading-[1.02] lg:text-6xl">
            50 posts of data,
            <br className="hidden sm:inline" />{' '}
            not 50 posts of noise.
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[var(--fg-muted)] sm:text-lg">
            A self-hosted tool for your own Instagram account. It tracks every metric as a time
            series, records the one variable you changed on each post, publishes reels on a schedule, and answers comment keywords with
            a DM.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-7 text-base font-semibold text-[var(--accent-fg)] transition-[filter] duration-150 hover:brightness-110"
            >
              Open the Dashboard
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <a
              href="#what-it-does"
              className="inline-flex h-12 items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-raised)] px-7 text-base font-semibold transition-colors duration-150 hover:bg-[var(--bg-sunken)]"
            >
              See What It Does
            </a>
          </div>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-[var(--fg-subtle)]">
            <Lock aria-hidden="true" className="size-3" />
            Single user, shared secret. There is no signup because there is nothing to sign up for.
          </p>
        </section>

        {/* ---------------- Funnel hero visual ---------------- */}
        <section id="diagnosis" className="mx-auto w-full max-w-5xl px-5 pb-16">
          <div className="overflow-hidden rounded-[1.75rem] border border-[var(--border)] bg-[var(--bg-raised)] p-6 sm:p-10">
            <p className="text-xs font-semibold tracking-[0.18em] text-[var(--fg-subtle)] uppercase">
              The Diagnosis
            </p>
            <h2 className="mt-3 max-w-2xl text-2xl leading-snug font-bold tracking-tight text-balance sm:text-3xl">
              Reach is rarely the problem. Most reel views already come from non-followers.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
              The bottleneck sits further down the funnel: view → profile visit → follow. So the
              dashboard opens on the funnel and marks its weakest step, instead of leading with a
              view count that already looks fine.
            </p>

            <ol className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: 'Views', value: '12,000', weak: false },
                { label: 'Unique Viewers', value: '7,000', weak: false },
                { label: 'Profile Visits', value: '200', weak: true },
                { label: 'Follows', value: '—', weak: true },
              ].map((step) => (
                <li
                  key={step.label}
                  className={`rounded-2xl border px-4 py-4 ${
                    step.weak
                      ? 'border-[var(--bad)] bg-[var(--bad-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg-sunken)]'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold tracking-wide uppercase ${
                      step.weak ? 'text-[var(--bad)]' : 'text-[var(--fg-muted)]'
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="tnum mt-1 text-2xl font-bold">{step.value}</p>
                  {step.weak ? (
                    <p className="mt-1 text-xs font-medium text-[var(--bad)]">2.7% conversion</p>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------- Stat bento ---------------- */}
        <section className="mx-auto w-full max-w-5xl px-5 pb-16">
          <div className="grid gap-4 sm:grid-cols-3">
            {statCards.map((card) => (
              <div
                key={card.label}
                className={`flex min-h-44 flex-col justify-end rounded-[1.5rem] border p-6 ${
                  card.accent
                    ? 'border-transparent bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border)] bg-[var(--bg-raised)]'
                }`}
              >
                <p className="tnum text-4xl font-bold tracking-[-0.04em] sm:text-5xl">{card.value}</p>
                <p
                  className={`mt-2 text-sm leading-snug ${
                    card.accent ? 'opacity-80' : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {card.label}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--fg-subtle)]">
            {stats?.hasData
              ? 'Live from this account, not a marketing figure.'
              : "Example figures until the first ingest replaces them with this account's own."}
          </p>
        </section>

        {/* ---------------- Four pillars ---------------- */}
        <section id="what-it-does" className="mx-auto w-full max-w-5xl px-5 pb-16">
          <h2 className="max-w-2xl text-2xl leading-tight font-bold tracking-[-0.025em] text-balance sm:text-4xl">
            Four things, and nothing else.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
            No team seats, no client accounts. It is one tool for one account, so every feature has
            to earn its place against the funnel.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {PILLARS.map(({ Icon, title, body, visual }) => (
              <article
                key={title}
                className="flex flex-col rounded-[1.5rem] border border-[var(--border)] bg-[var(--bg-raised)] p-6"
              >
                <PillarVisual kind={visual} />
                <h3 className="mt-6 flex items-center gap-2 text-lg font-bold tracking-tight">
                  <Icon aria-hidden="true" className="size-4 text-[var(--fg-muted)]" />
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* ---------------- Limits ---------------- */}
        <section id="limits" className="mx-auto w-full max-w-5xl px-5 pb-16">
          <h2 className="text-2xl leading-tight font-bold tracking-[-0.025em] text-balance sm:text-4xl">
            What it will not do.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
            Stated up front so expectations stay calibrated. These are boundaries of the data, not
            features waiting to be built.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {LIMITS.map(([title, body]) => (
              <div
                key={title}
                className="rounded-[1.5rem] border border-dashed border-[var(--border-strong)] p-6"
              >
                <h3 className="text-base font-bold tracking-tight">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- CTA ---------------- */}
        <section className="mx-auto w-full max-w-5xl px-5 pb-20">
          <div className="rounded-[1.75rem] bg-[var(--accent)] px-6 py-12 text-center text-[var(--accent-fg)] sm:px-10 sm:py-16">
            <h2 className="mx-auto max-w-2xl text-2xl leading-tight font-bold tracking-[-0.03em] text-balance sm:text-4xl">
              The data is already collecting. Go look at it.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed opacity-80 sm:text-base">
              Sign in with the app secret. Single user, no signup, nothing to configure in the
              browser.
            </p>
            <Link
              href="/login"
              className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-[var(--bg-raised)] px-7 text-base font-semibold text-[var(--fg)] transition-[filter] duration-150 hover:brightness-95"
            >
              Open the Dashboard
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-7 text-xs text-[var(--fg-subtle)]">
          <span translate="no">myinsta · self-hosted, single account</span>
          <span>Not affiliated with Instagram or Meta</span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Schematic previews of the real screens. Drawn in CSS rather than shipped as
 * screenshots, so they never go stale and cost no bytes.
 */
function PillarVisual({ kind }: { kind: string }) {
  const frame =
    'flex h-36 items-end gap-1.5 overflow-hidden rounded-2xl bg-[var(--bg-sunken)] p-4';

  if (kind === 'velocity') {
    const bars = [18, 34, 52, 61, 70, 76, 80, 83, 85];
    return (
      <div className={frame} aria-hidden="true">
        {bars.map((h, i) => (
          <div
            key={i}
            style={{ height: `${h}%` }}
            className="flex-1 rounded-t-md bg-[var(--accent)] opacity-[0.85]"
          />
        ))}
      </div>
    );
  }

  if (kind === 'delta') {
    const rows = [
      ['Sends / Reach', '+62%', 'good'],
      ['Watch-Through', '+11%', 'good'],
      ['Skip Rate', '−24%', 'bad'],
    ] as const;
    return (
      <div className={`${frame} flex-col justify-center gap-2`} aria-hidden="true">
        {rows.map(([label, delta, tone]) => (
          <div key={label} className="flex w-full items-center justify-between gap-2">
            <span className="text-xs text-[var(--fg-muted)]">{label}</span>
            <span
              className={`tnum rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                tone === 'good'
                  ? 'bg-[var(--good-soft)] text-[var(--good)]'
                  : 'bg-[var(--bad-soft)] text-[var(--bad)]'
              }`}
            >
              {delta}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === 'tags') {
    const tags = ['networking', 'x-vs-y', 'question', 'english', 'text-card', 'interview-prep'];
    return (
      <div className={`${frame} flex-wrap content-center gap-1.5`} aria-hidden="true">
        {tags.map((tag) => (
          <span
            key={tag}
            className="rounded-md border border-[var(--border-strong)] px-2 py-1 text-[11px] font-medium text-[var(--fg-muted)]"
          >
            {tag}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className={`${frame} items-center justify-center`} aria-hidden="true">
      <div className="flex w-full flex-col gap-1.5 rounded-xl bg-[var(--bg-raised)] p-3.5">
        <span className="h-2 w-12 rounded-full bg-[var(--fg-subtle)] opacity-40" />
        <span className="h-4 w-full rounded bg-[var(--crimson,#e03b3b)] opacity-90" />
        <span className="h-4 w-4/5 rounded bg-[var(--accent)] opacity-70" />
        <span className="mt-0.5 h-2 w-2/3 rounded-full bg-[var(--highlight,#ffd93d)]" />
      </div>
    </div>
  );
}
