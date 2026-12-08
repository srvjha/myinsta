# Self-hosting myinsta

This guide takes you from nothing to a running instance connected to **your
own** Instagram professional account: stats, comment-to-DM automations and
reel publishing. It assumes you have never used Meta's developer dashboard.

Throughout, `insta.example.com` stands for your domain. Replace it everywhere.

Contents

1. [Prerequisites](#1-prerequisites)
2. [Create the Meta app](#2-create-the-meta-app)
3. [Add the permissions](#3-add-the-permissions-before-generating-a-token)
4. [Connect your Instagram account](#4-connect-your-instagram-account)
5. [Environment variables](#5-environment-variables) (and [Sign in with Google](#51-optional-sign-in-with-google))
6. [Deploy](#6-deploy)
7. [Webhooks](#7-webhooks-instant-automations)
8. [Going Live](#8-going-live)
9. [Your first automation](#9-your-first-automation)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Prerequisites

- **An Instagram professional account** (Business or Creator). In the
  Instagram app: Settings → Account type and tools → Switch to professional
  account. A Facebook Page is *not* needed: this app uses *Instagram Login*.
- **A Meta developer account.** Sign in at
  <https://developers.facebook.com> with a Facebook account and accept the
  developer terms (it asks to verify a phone number or email).
- **Somewhere to run it**, one of:
  - a Linux server (VPS) with Docker and Docker Compose, 1 GB RAM or more
    (recommended), or
  - a [Railway](https://railway.com) account, or
  - Vercel + Neon (works, with caveats; see [6.3](#63-vercel--neon-with-caveats)).
- **A domain** where you can add DNS records, e.g. `insta.example.com`.
  Webhooks, the Meta app's privacy-policy URL and reel publishing all need a
  public HTTPS URL.

Keep a text file open as you go: you'll collect an app ID and a few secrets.

---

## 2. Create the Meta app

1. Go to <https://developers.facebook.com/apps> → **Create app**.
2. **App details**: any name (it is shown to people who message you only in
   a few places), and your contact email.
3. **Use cases**: choose **Manage messaging & content on Instagram** (it may
   sit under the *Content management* or *Others* filter). This is the
   *Instagram API with Instagram Login*. Do **not** pick the generic "Other"
   app type: that creates an app on the older Facebook-Login path.
4. **Business**: connecting a business portfolio is optional. You can skip it
   for now; Meta may ask for one later at Going Live.
5. Finish the wizard. You land on the app dashboard, in **Development** mode.
6. Open **Use cases** (left menu) → *Manage messaging & content on Instagram*
   → **Customize**. You'll see **API setup with Instagram login** with
   numbered steps. This page is where most of the setup happens.

### Which ID and secret go where

A Meta app has **two** sets of credentials. Mixing them up is the most common
setup error.

| Where in the dashboard | Label | Env var |
| --- | --- | --- |
| Use cases → Customize → **API setup with Instagram login** (top of the page) | **Instagram app ID** | `IG_APP_ID` |
| same place (click *Show*) | **Instagram app secret** | `IG_APP_SECRET` |
| **App settings → Basic** | App ID | not used |
| **App settings → Basic** (click *Show*) | App secret | `META_APP_SECRET`, *only* if webhook signatures fail (section 10) |

---

## 3. Add the permissions (before connecting)

On the use case page, open **Permissions and features** (or *Customize* →
*Permissions*). Click **Add** next to each of these five:

| Permission | Used for |
| --- | --- |
| `instagram_business_basic` | profile, media list (required for everything) |
| `instagram_business_manage_comments` | reading comments, private replies (comment automations) |
| `instagram_business_manage_messages` | DMs, button taps, story replies and mentions |
| `instagram_business_content_publish` | publishing reels from Create |
| `instagram_business_manage_insights` | views, reach, saves, shares, follower data |

> **Important: token scopes are fixed when the token is generated.**
> Add *all* the permissions first, *then* connect. If you add a permission
> later, click **Reconnect** on Settings (or generate a new token and install
> it again). The classic
> symptom: automations see no comments at all (the comments list comes back
> empty) because the token lacks `instagram_business_manage_comments`.

In Development mode you don't need App Review for any of these; the
permissions work for accounts that have a role on the app (yours).

---

## 4. Connect your Instagram account

Do this once the app is deployed (section 6): it needs `IG_APP_ID`,
`IG_APP_SECRET`, `APP_URL` and a working database.

### 4.1 From the app (recommended)

1. **Register the redirect URI with Meta.** Meta dashboard → your use case →
   **API setup with Instagram business login** → step *Set up Instagram
   business login* → **Business login settings** → **OAuth redirect URIs**:
   add

   ```
   https://insta.example.com/api/ig/oauth/callback
   ```

   It must equal `APP_URL` + `/api/ig/oauth/callback` exactly (scheme, host,
   no trailing slash). Save.
2. If your Instagram account doesn't have a role on the app yet: **App roles
   → Roles → Add People → Instagram Tester**, enter your username, then
   accept the invite in Instagram (Settings → Website permissions → Apps and
   websites → Tester invites).
3. Sign in to the dashboard, open **Settings** → *Instagram Connection* →
   **Connect Instagram**. Log in to Instagram and approve **all** the
   permissions.
4. You land back on Settings with "Instagram connected as @you". The app has
   exchanged the code for a 60-day token, stored it, and subscribed the
   account to webhooks (`comments`, `messages`, `messaging_postbacks`). If the
   notice says the webhook subscription failed, finish section 7 and use
   **Subscribe account** on `/automations`.
5. Check what your account returns: the **Probe** button on Settings (or
   `pnpm ig:probe`).

Use **Reconnect** any time: after adding a permission, after a token lapsed,
or to switch accounts. The token is never shown in the browser or the logs.

### 4.2 From the command line (headless alternative)

1. On **API setup with Instagram business login**, step **Generate access
   tokens** → **Add account**, log in and approve all the permissions, then
   click **Generate token** and copy it.
2. Install it:

   ```sh
   # Short-lived token: exchanges it for a 60-day one, then stores it
   pnpm ig:token <token>

   # Already long-lived (the dashboard's tokens usually are): store as is
   pnpm ig:token <token> --store

   # Inside the Docker deployment
   docker compose -f docker-compose.prod.yml exec app pnpm ig:token <token> --store
   # or: docker exec <app-container> pnpm ig:token <token> --store
   ```

   If the plain form fails with an exchange error, use `--store`.
3. The script prints your `IG_USER_ID`. Add it to your env file (optional,
   used by the CLI scripts). Subscribe webhooks with `pnpm ig:subscribe`
   (section 7).

Either way the token is saved in the `ig_tokens` table and **refreshes
itself** before it expires (the in-app scheduler checks every 6 hours; on
Vercel, the `token-refresh` cron does it). If it ever lapses completely,
click **Reconnect** (or run `pnpm ig:token` again).

---

## 5. Environment variables

`.env.example` is the annotated template; `src/lib/env.ts` validates it on
boot and refuses to start with a clear error. A blank value counts as unset.

| Variable | Required | What it is |
| --- | --- | --- |
| `DATABASE_URL` | **yes** | Postgres connection string. Set automatically by `docker-compose.prod.yml`. |
| `POSTGRES_PASSWORD` | Docker Compose | Password for the bundled Postgres. `openssl rand -hex 24`. |
| `APP_SECRET` | **yes** on any deployment | Dashboard login password, ≥ 16 chars. `openssl rand -hex 32`. Falls back to `IG_APP_SECRET` if blank; don't rely on that. |
| `CRON_SECRET` | **yes** | Bearer token for `/api/cron/*`, ≥ 16 chars, different from `APP_SECRET`. `openssl rand -hex 32`. |
| `DISABLE_AUTH` | no | `true` skips the login. Localhost only. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Turn on *Sign in with Google* (section 5.1). Both must be set. |
| `ALLOWED_EMAILS` | with Google | Comma-separated Google addresses allowed in, case-insensitive. Empty refuses everyone. |
| `IG_APP_ID` | **yes** | *Instagram* app ID (section 2). |
| `IG_APP_SECRET` | **yes** | *Instagram* app secret (section 2). |
| `IG_USER_ID` | no | Stored on connect; printed by `pnpm ig:token`. |
| `IG_ACCESS_TOKEN` | no | First-run seed token. Prefer *Connect Instagram* on Settings. |
| `IG_API_VERSION` | no | Default `v22.0`. |
| `IG_WEBHOOK_VERIFY_TOKEN` | for instant automations | Any string ≥ 12 chars, `openssl rand -hex 16`. Must equal the Verify token in Meta's webhook settings. |
| `META_APP_SECRET` | only if needed | Meta *App secret* (App settings → Basic), if webhook deliveries fail the signature check. |
| `APP_URL` | **yes** on a deployment | Public origin, no trailing slash: `https://insta.example.com`. Must be public HTTPS for webhooks and for Instagram to fetch reels you publish. The OAuth redirect URIs are built from it. |
| `TIMEZONE` | no | IANA zone for scheduling and dates, e.g. `Europe/Berlin`. Default `UTC`. |
| `ENABLE_OPENAI`, `OPENAI_API_KEY`, `OPENAI_MODEL` | for AI captions | OpenAI provider (on by default once the key is set). |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Gemini provider (on when the key is set). |
| `ENABLE_CLAUDE`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | no | Claude provider (needs both flag and key). |
| `AI_ROUTE_SCRIPT` | no | Force one caption provider: `openai`, `gemini` or `anthropic`. |
| `ENABLE_FAL`, `FAL_KEY` | no | Media-hosting fallback for publishing when `APP_URL` isn't public HTTPS. |
| `ENABLE_LOCAL_SCHEDULER` | no | In-app scheduler. Default on for servers, off on serverless. `false` disables. |
| `LIVE_INGEST_MINUTES` | no | Live-dashboard Instagram refresh interval (production server only). Default `5`; `0` disables. Each tick reads the media list (one call per 50 posts) and writes only posts whose numbers changed; the account is checked hourly, and once an hour the tick is a full run (reel watch time, demographics). |
| `DB_POOL_MAX` | no | Postgres connections per process. Default 10 (3 on Vercel). |

Without any AI key, Create still uploads, schedules and publishes; you write
the caption yourself.

### 5.1 Optional: Sign in with Google

Adds a **Continue with Google** button to the login page. The `APP_SECRET`
form stays available underneath (*Use app secret instead*), so you can never
lock yourself out by misconfiguring Google.

1. Open <https://console.cloud.google.com>, create (or pick) a project.
2. **APIs & Services → OAuth consent screen** (in newer consoles: *Google
   Auth Platform → Branding / Audience*):
   - User type **External** (or *Internal* if you're on Google Workspace).
   - App name, support email, developer contact. Scopes: none extra needed
     (`openid` and `email` are basic).
   - While the app is in *Testing*, add your own Google address under **Test
     users**. Publishing the consent screen is optional for a personal tool.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized redirect URIs:** `https://insta.example.com/api/auth/google/callback`
     (`APP_URL` + `/api/auth/google/callback`; add
     `http://localhost:3000/api/auth/google/callback` too if you test locally).
   - Create, then copy the **Client ID** and **Client secret**.
4. Set the env vars and restart:

   ```sh
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ALLOWED_EMAILS=you@example.com
   ```

Only addresses in `ALLOWED_EMAILS` with a verified email get in; everyone
else sees "not allowed". If `ALLOWED_EMAILS` is empty, every Google account is
refused and the login page says so. A Google sign-in mints the same session
as the secret form (30 days), so existing sessions stay valid.

---

## 6. Deploy

### 6.1 VPS with Docker Compose (recommended)

One always-on container: webhooks are answered instantly, the in-app
scheduler runs every job (no GitHub Actions), and uploads have local disk and
ffprobe. `docker-compose.prod.yml` runs the app and Postgres. It publishes no
ports; a [Caddy](https://caddyserver.com) reverse proxy on the external
Docker network `caddy-edge` terminates HTTPS and reaches the app by the name
`myinsta-app`.

**a. DNS.** At your DNS provider, add an **A record** `insta` → your server's
IPv4 (and AAAA for IPv6 if you have one). On Cloudflare, set it to
*DNS only* (grey cloud) at least until the certificate is issued. Do this
**first**, and don't open the URL in a browser until the record exists (see
[DNS negative caching](#dns-negative-caching)).

**b. Caddy.** If your server already runs a Caddy on a `caddy-edge` network,
add this block to its Caddyfile and reload it:

```caddy
insta.example.com {
	encode zstd gzip
	reverse_proxy myinsta-app:3000
}
```

If you don't run Caddy yet, create the network and a tiny Caddy project
next to the app (e.g. `~/caddy/`):

```sh
docker network create caddy-edge
mkdir -p ~/caddy && cd ~/caddy
```

`~/caddy/Caddyfile`: the block above.

`~/caddy/docker-compose.yml`:

```yaml
services:
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ['80:80', '443:443', '443:443/udp']
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    networks: [caddy-edge]

volumes:
  caddy_data:
  caddy_config:

networks:
  caddy-edge:
    external: true
```

```sh
docker compose up -d
```

Ports 80 and 443 must be open in your firewall. Caddy obtains the certificate
automatically once DNS points at the server. (Prefer another proxy such as
nginx or Traefik? Point it at the app container's port 3000 and remove the
`caddy-edge` network from `docker-compose.prod.yml`, or publish
`127.0.0.1:3000:3000` on the `app` service.)

**c. The app.**

```sh
git clone https://github.com/srvjha/myinsta.git
cd myinsta
cp .env.example .env.production
```

Edit `.env.production`: set `POSTGRES_PASSWORD`, `APP_SECRET`, `CRON_SECRET`,
`IG_APP_ID`, `IG_APP_SECRET`, `IG_WEBHOOK_VERIFY_TOKEN`,
`APP_URL=https://insta.example.com`, `TIMEZONE`, and an AI key if you want
captions. Leave `DATABASE_URL` as is; the compose file overrides it.

```sh
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml logs -f app
```

- **Migrations run on every boot** (`pnpm db:migrate` before `next start`).
- Uploaded reels and covers live in the `media` volume at **`/app/.media`**;
  the database in `pgdata`. Back both up.
- `https://insta.example.com/api/health` answers `{ "ok": true }` once the
  app and database are up. It suits an uptime monitor.

**d. Connect Instagram** (section 4): Settings → **Connect Instagram**, or

```sh
docker compose -f docker-compose.prod.yml exec app pnpm ig:token <token> --store
```

**Updating:** `git pull && docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build`.

### 6.2 Railway

`railway.toml` builds the `Dockerfile` and health-checks `/api/health`.

1. `railway login`, then from the repo: `railway init` and `railway up`.
2. In the project, add **Postgres** (same region). On the app service set
   `DATABASE_URL=${{Postgres.DATABASE_URL}}`. Migrations run on every boot.
3. Add a **volume** on the app service mounted at `/app/.media`.
4. Set the variables from section 5 (`APP_URL` = your domain).
5. **Custom domain:** service → Settings → Networking → *Custom domain* →
   `insta.example.com`. Add the `CNAME` Railway shows at your DNS provider
   (DNS only on Cloudflare until the certificate is issued).
6. Connect Instagram from Settings (section 4), or install a token:
   `railway run pnpm ig:token <token> --store` (runs
   locally with the service's variables; your machine must reach the
   database, so use Postgres's public URL), or `railway ssh` into the service
   and run it there.

### 6.3 Vercel + Neon (with caveats)

Works for stats and automations, but:

- **Cold starts slow DMs.** A scaled-to-zero function and a sleeping database
  add 1–3 s to the first comment after a quiet spell.
- **Reel publishing is not reliable.** Uploads land on a function's
  ephemeral disk, which a later publish run can't see. Instagram must fetch
  media from a public URL, which here means fal (`ENABLE_FAL=true`,
  `FAL_KEY`). Publish from an always-on instance if you can.
- **No in-app scheduler.** Timers run from GitHub Actions instead.

Steps:

1. **Neon:** create a project at <https://console.neon.tech>, copy the
   **pooled** connection string (host contains `-pooler`, keep
   `?sslmode=require`) as `DATABASE_URL`, and create the schema from your
   machine: `DATABASE_URL='postgres://…' pnpm db:migrate`. Re-run after every
   pull that adds a file under `drizzle/`.
2. **Vercel:** import the repository (Next.js preset), add the section 5
   variables for Production, deploy, then set `APP_URL` to the deployment URL
   and redeploy.
3. **GitHub Actions secrets** (repo → Settings → Secrets and variables →
   Actions): `APP_URL` (no trailing slash) and `CRON_SECRET` (same as on
   Vercel). The workflows in `.github/workflows/` then call:

   | Workflow | Schedule | Route |
   | --- | --- | --- |
   | `publish.yml` | every 5 min | `/api/cron/publish` |
   | `automations.yml` | every 30 min | `/api/cron/automations` (poll fallback) |
   | `ingest.yml` | hourly | `/api/cron/ingest` |
   | `token-refresh.yml` | Mondays 02:30 UTC | `/api/cron/token-refresh` |

   Run one by hand (Actions → workflow → Run workflow) to check: a 401 means
   `CRON_SECRET` differs. `vercel.json` adds two daily Vercel crons (token
   refresh, automations) as a backup, because GitHub pauses scheduled
   workflows in repositories with no activity for 60 days.

On a forked repo that you deploy with Docker or Railway, you can disable these
workflows; with no secrets set they just fail harmlessly.

---

## 7. Webhooks (instant automations)

Without webhooks, automations answer on the poll (15 minutes on a server, 30
on Vercel). With them, within seconds. The webhook and the poll share one
claim per comment or message, so nobody is messaged twice.

1. Meta dashboard → your use case → **API setup with Instagram login** →
   **Configure webhooks**:
   - **Callback URL:** `https://insta.example.com/api/webhooks/instagram`
   - **Verify token:** the value of `IG_WEBHOOK_VERIFY_TOKEN`

   Click **Verify and save**. Meta calls the URL and the app echoes the
   challenge. (This fails if the app isn't deployed, DNS doesn't resolve yet,
   or the two tokens differ.)
2. In the field list below, **Subscribe** to `comments`, `messages` and
   `messaging_postbacks`.
3. **Subscribe your account** so Meta sends its events to this app.
   *Connect Instagram* on Settings already does this; to redo it, open
   `/automations` in the dashboard → *Instant replies* → **Subscribe
   account**. Or from a shell with the production env:
   `pnpm ig:subscribe` (`--check` only reads).
4. **Test:** in Meta's webhook field list, click **Test** next to `comments`.
   `/automations` should show "last event … ago" within seconds.

The endpoint is public (Meta can't log in), and every POST is authenticated by
its `X-Hub-Signature-256` HMAC (with `IG_APP_SECRET`, or `META_APP_SECRET`).
Raw deliveries are kept 14 days.

**In Development mode, Meta sends only these dashboard test events, not real
comments.** For real traffic, go Live.

---

## 8. Going Live

1. **App settings → Basic**, fill in:
   - **App domains:** `insta.example.com`. Meta rejects the URLs below if
     their domain isn't listed here.
   - **Privacy Policy URL:** `https://insta.example.com/privacy` (the app
     serves this page publicly).
   - **Terms of Service URL:** the same page is acceptable for a personal
     tool, or your own.
   - **User data deletion:** choose *Data deletion instructions URL* →
     `https://insta.example.com/privacy` (it has a "Deleting your data"
     section).
   - **App icon** (1024×1024) and **Category** (e.g. *Business and pages*).
   - Save changes.
2. **Advanced Access:** under the use case's permissions, request
   **Advanced Access** for `instagram_business_manage_comments` and
   `instagram_business_manage_messages`. Comment webhooks need it.
3. **App Review / Business verification**, if the dashboard asks: submit a
   short screencast of the automation flow (comment → DM → button → link) and
   complete business verification. Not every app is asked.
4. At the top of the dashboard, switch **App Mode** from **Development** to
   **Live** (or *Publish*).
5. Back on `/automations`, click **Re-check**. Comment on one of your posts
   from another account; it should appear as the last event within seconds.

---

## 9. Your first automation

1. `/automations` → **New automation**. Pick *Comment on a post or reel*, choose the
   post (or all posts), the keyword(s), the private-reply text, the button
   label and the link. Optionally: follow gate, follow-up, daily cap.
2. Save. A new rule is **inactive** and in **dry run**.
3. Switch it **on**, still in dry run.
4. From **another** Instagram account, comment the keyword on the post.
5. Check the rule's **activity log**: it should show the comment as
   `dry-run` (matched, nothing sent).
6. Turn **dry run off**. The next matching comment gets the real private
   reply. Test once more from the other account: reply → tap the button →
   the link arrives.

---

## 10. Troubleshooting

### DNS negative caching

If you opened `https://insta.example.com` *before* the DNS record existed,
your resolver cached "this name doesn't exist" (NXDOMAIN). That answer is
cached for up to the zone's SOA minimum TTL: **30 minutes on Cloudflare**,
sometimes hours elsewhere. The site looks broken for you while it works for
everyone else. Create the DNS record first, then open the URL. If you already
hit it: wait it out, test with `dig @1.1.1.1 insta.example.com`, or in Chrome
enable *Settings → Privacy and security → Security → Use secure DNS* (e.g.
Cloudflare) to bypass your local resolver. Meta's webhook verification can hit
the same cached answer, so retry after the TTL.

### Webhook "bad signature"

`/automations` reports deliveries failing the signature check: set
`META_APP_SECRET` to the Meta **App secret** (App settings → Basic) and
restart. Both secrets are then accepted.

### Comments come back empty / comment automations never fire

The token lacks `instagram_business_manage_comments`. Add the permission
(section 3), then **Reconnect** on Settings (or generate a new token and
install it with `pnpm ig:token <token> --store`).

### Webhook events don't arrive

- The Meta app is still in **Development** mode: only dashboard test events
  are sent. Go Live (section 8).
- The account isn't subscribed: **Subscribe account** on `/automations`, or
  `pnpm ig:subscribe --check`.
- The fields aren't subscribed in Meta's webhook settings (`comments`,
  `messages`, `messaging_postbacks`).
- Advanced Access for comments/messages hasn't been granted.
- The URL isn't reachable from the internet: check
  `curl https://insta.example.com/api/health`.

The poll still answers missed comments within ~15 minutes in the meantime.

### Publishing fails

Instagram downloads the reel and cover from your server. `APP_URL` must be
your **public HTTPS** origin (not localhost, not http), reachable from the
internet, and the `/app/.media` volume must persist between restarts.
Otherwise configure fal (`ENABLE_FAL=true`, `FAL_KEY`). Also check that the
token has `instagram_business_content_publish`.

### Connect Instagram fails

- "Invalid redirect URI" on Instagram's page: the URI under *Business login
  settings → OAuth redirect URIs* must equal
  `https://insta.example.com/api/ig/oauth/callback` exactly, and `APP_URL`
  must be that same origin.
- Back on Settings with "Could not finish connecting": check that `IG_APP_ID`
  and `IG_APP_SECRET` are the *Instagram* app ID and secret (section 2); the
  server log line `[ig-connect]` has Meta's message.
- "expired or did not match": the attempt took over 10 minutes, or was started
  in another browser. Try again.

### Google sign-in fails

- Google shows `redirect_uri_mismatch`: add
  `https://insta.example.com/api/auth/google/callback` under the OAuth
  client's *Authorized redirect URIs*, matching `APP_URL`.
- "not allowed to sign in here": add the address to `ALLOWED_EMAILS` and
  restart. Google error 403 `access_denied` while the consent screen is in
  *Testing*: add yourself as a test user.

### "Invalid environment configuration" on boot

The log lists each missing or invalid variable. Common ones: `CRON_SECRET`
shorter than 16 characters, `IG_WEBHOOK_VERIFY_TOKEN` shorter than 12, no
`APP_SECRET`/`IG_APP_SECRET`.

### Token expired

A token that lapsed can't be refreshed. Click **Reconnect** on Settings, or
generate a new one (section 4.2) and run `pnpm ig:token <token> --store`. The banner in the app disappears once a
valid token is stored.

### DMs only reach some people

That's Meta's messaging rules, not a bug: one private reply per comment,
within 7 days; ~750 private replies per hour; anything further only after the
person engages, within 24 hours. See the README's *Instagram limits*.
