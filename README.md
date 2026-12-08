# myinsta

A self-hosted Instagram creator tool for **one** Instagram professional account:
your stats, your comment-to-DM automations and your reel publishing, on your
own server, through the official Instagram Graph API.

No SaaS, no multi-tenancy, no signup. You run it, you connect your account, you
own the data.

## Features

**Stats**
- **Dashboard**: followers, reach, views and the view → profile → follow
  funnel, stored as a time series rather than snapshots, and refreshed live.
- **Post Explorer**: every post with its metrics over time, derived ratios
  (sends per reach, watch-through, replay ratio, velocity) benchmarked against
  your own median, and per-post tags for the one variable you changed.

**Automations** (comment-to-DM and friends)
- **Comment keyword → private reply** with a button; the tap sends the link.
- Other triggers: **keyword in a DM**, **story reply**, **story mention**.
- **Follow gate** (ask them to follow before the link is delivered),
  **follow-up** message if they never tap, **daily caps** per rule.
- **Dry run**: new rules log what they would send and send nothing.
- Real-time via Meta webhooks, with a polling safety net.

**Create**
- Upload a reel, add an optional cover image.
- AI caption variants + hashtags tiered by what has worked on your account
  (OpenAI, Gemini or Claude; optional), written in your voice profile.
- Publish now or schedule it.

## Screenshots

> _Coming soon._ <!-- Add images under docs/screenshots/ and reference them here. -->

| Dashboard | Post Explorer | Automations | Create |
| --- | --- | --- | --- |
| _todo_ | _todo_ | _todo_ | _todo_ |

## Quick start (local development)

Requirements: Node 24+, pnpm (`corepack enable`), Docker (for the local
Postgres).

```sh
git clone https://github.com/srvjha/myinsta.git
cd myinsta
pnpm install
cp .env.example .env      # set CRON_SECRET and APP_SECRET (openssl rand -hex 32)
pnpm db:up               # Postgres in Docker on localhost:5433 (docker-compose.yml)
pnpm db:migrate           # create the schema; re-run after pulling new migrations
pnpm dev                  # Next.js on :3000 (also starts the database if it is down)
```

Open <http://localhost:3000> and sign in with `APP_SECRET` (or, optionally,
with Google: see *Sign in with Google* in the self-hosting guide). Set
`DISABLE_AUTH=true` locally if you'd rather skip the login screen.

Without Instagram credentials the app runs, but has nothing to show. To
connect your account (Meta app, permissions, token, webhooks) follow
**[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)**: once the Meta app exists,
**Connect Instagram** on Settings does the token and webhook subscription for
you. Locally you can also store a token with `pnpm ig:token <token>`, then
pull data with the Refresh button. Optional
demo data: `pnpm db:seed`.

Note that webhooks and reel publishing need a public HTTPS URL, so those two
only work on a deployed instance (or behind a tunnel).

## Deploy

See **[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)** for the full guide:

- **VPS with Docker Compose** (recommended): `docker-compose.prod.yml` behind
  Caddy, Postgres included, migrations run on boot.
- **Railway**: `railway.toml`, one always-on container plus Postgres.
- **Vercel + Neon**: works for stats; slower DMs (cold starts) and no reliable
  reel publishing.

## Architecture

One Next.js process (App Router) and one Postgres database.

```
Instagram ──webhook──▶ /api/webhooks/instagram ──▶ ig_webhook_events
                                    │
                                    ▼
                    match keywords ─▶ claim row in dm_sends ─▶ Graph API send
                                    ▲
     in-process scheduler ──poll────┘   (safety net, every 15 min)
       ├─ publish queue      (every minute)
       ├─ token refresh      (checked every 6 h)
       └─ live ingest        (every LIVE_INGEST_MINUTES)

Browser ──every 4 s──▶ /api/live (fingerprint) ──changed?──▶ router.refresh()
```

- **Webhook → claim → send.** Meta POSTs comments and messages to
  `/api/webhooks/instagram`. Each delivery is verified by its
  `X-Hub-Signature-256`, stored, and matched against every rule's keywords
  before any further database work. A match **claims** the comment or message
  in `dm_sends` (a unique row) before sending, so a person is never messaged
  twice, even when the webhook and the poll race.
- **Poll safety net.** Webhooks can be missed. The automations poll re-reads
  recent comments and the inbox and goes through the same claim, so anything
  missed is answered late rather than never.
- **Live dashboard.** The open page polls `/api/live`, which returns one
  fingerprint of the newest write across the tables the dashboard shows. Only
  when it changes does the page call `router.refresh()`, re-rendering server
  components in place.
- **In-process scheduler** (`src/lib/scheduler.ts`). On a long-running server
  it runs the publish queue, token refresh, the automations poll and a light
  Instagram ingest. On serverless hosts it switches itself off and the same
  jobs run from GitHub Actions hitting `/api/cron/*`. All jobs claim their
  work first, so running both is safe.
- **Media for publishing.** Instagram fetches reels from a URL instead of
  accepting uploads. With a public HTTPS `APP_URL`, this server serves each
  queued file under an unguessable token at `/api/media/public/…`; otherwise
  files go to fal.ai storage.

## Instagram limits you should know

These are Meta's rules, not the app's:

- **One private reply per comment**, and only **within 7 days** of the
  comment.
- About **750 private replies per hour** per account.
- After the private reply, you can only message the person again **after they
  engage** (tap a button or write back), and then **within 24 hours**.
- The Graph API budget is small: plan on roughly **200 calls per hour** per
  account. The scheduler's defaults (live ingest every 10 minutes, about 9
  calls per run) leave room for automations and manual refreshes.
- Webhooks deliver real events only when the Meta app is **Live**. In
  Development mode, only the dashboard's test events arrive.
- The API only returns data for accounts you own. No competitor data, and no
  per-second retention curve.

## Tech stack

- [Next.js 15](https://nextjs.org) (App Router) and React 19
- [Drizzle ORM](https://orm.drizzle.team) + PostgreSQL
- Instagram Graph API with Instagram Login (`graph.instagram.com`)
- Tailwind CSS 4, Radix UI, Recharts
- OpenAI / Gemini / Anthropic SDKs for captions (optional), fal.ai for media
  hosting fallback (optional)
- ffmpeg/ffprobe for reading uploaded reels
- Docker, Caddy

## Contributing

Issues and pull requests are welcome.

- `pnpm typecheck && pnpm lint` must pass (CI runs both).
- Schema changes: edit `src/lib/db/schema.ts`, then `pnpm db:generate` and
  commit the new file under `drizzle/`.
- Keep it single-account. Multi-tenant features are out of scope.
- Never commit `.env*` files or tokens.

## License

[MIT](LICENSE).

Not affiliated with Instagram or Meta.
