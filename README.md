# Gobbit

A collaborative, categorizable knowledge repository supporting multiple item types (text, links, images, tables, calculations) with role-based access, soft deletion, and keyset pagination. Built with TypeScript, Hono, Drizzle ORM, and PostgreSQL.

## Prerequisites

- **Node.js** ≥ 22
- **pnpm** 11 (managed via Corepack; run `corepack enable` once)
- **Docker** (for Compose and integration tests)

## Quick Start

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Set up environment:**
   ```bash
   cp .env.example .env
   ```
   Set `SEED_OWNER_EMAIL` to your address. Local defaults use the console mailer (sign-in links are printed to the API log) and `COOKIE_SECURE=false`. `pnpm dev` and the `pnpm db:*` scripts load this root `.env` automatically when it exists; variables already set in your shell win.

3. **Start the database:**
   ```bash
   docker compose -f infra/docker-compose.yml -f infra/docker-compose.local.yml up -d db
   ```

4. **Migrate and seed:**
   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```
   The seed creates only the owner account and user from `SEED_OWNER_EMAIL` (no sample decks). If `SMOKE_SESSION_TOKEN` is set it also upserts a 365-day owner bearer session with that token (for `api.http`; e2e does not use it).

5. **Start the development server:**
   ```bash
   pnpm dev
   ```
   Runs the API on `http://localhost:3000` and the Reader PWA (Vite) on `http://localhost:5173`. Vite proxies `/api` (prefix stripped) and `/s` to the API, the same paths the web image's Caddyfile routes, so open the app at **http://localhost:5173** and everything — magic links, the session cookie, API calls — lives on that one origin (D64). The API side also starts the worker (`dev:server` + `dev:worker`), which only embeds when `OPENROUTER_API_KEY` or `OPENAI_API_KEY` is set. Its retention jobs always run: `search_queries` and `ingest_jobs` pruning, and `prune-deleted-items` (Sundays 05:00 UTC, hard-deletes cards soft-deleted more than 30 days ago). With `CLOUDINARY_URL` set it also runs `media-sweep` (daily 06:00 UTC): stored images older than 7 days that no card references (never saved, or their card was purged) are deleted from Cloudinary and from the `assets` table, and it works `link-snapshot` (copies a link card's preview image into Cloudinary after each save). `link-check-sweep` (daily 06:30 UTC, always on) checks up to 100 published link cards whose monthly check is due and flags links that look dead (two failed checks in a row) or changed (different page title). `pnpm dev:api` / `pnpm dev:web` run one side only.

6. **Verify health:**
   ```bash
   curl http://localhost:3000/health
   ```

7. **Sign in:** see [Authentication](#authentication) below.

## Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | `postgres://gobbit:gobbit@localhost:5432/gobbit` | PostgreSQL connection string |
| `PORT` | `3000` | API server port |
| `NODE_ENV` | `development` | Environment (development, test, production) |
| `API_URL` | `http://localhost:${PORT}` | Public API address used in magic links (**required in production**). Local `.env`: `http://localhost:5173/api` (through the Vite proxy) |
| `APP_URL` | — | Web app origin; sign-in/invite callbacks redirect here (falls back to `${API_URL}/me`) and share links/private OG image use it. Local `.env`: `http://localhost:5173` |
| `CLOUDINARY_URL` | — | The "API environment variable" URL from the Cloudinary console; **required in production**. Uploads generated share images and signs the card editor's direct photo uploads (`POST /decks/{id}/media/sign`; without it image cards are off in the editor); only the cloud name reaches clients (`GET /config`). No upload preset is needed: the API signs folder, tags and formats itself (an optional signed preset with a size cap is not used yet) |
| `CLOUDINARY_ROOT_FOLDER` | `gobbit` | Parent folder of every upload. Environments that share one Cloudinary account each need their own (production `gobbit/prod`, staging `gobbit/staging`). Changing it only affects new uploads: never move or rename existing files in Cloudinary, their ids are stored in the database |
| `LOG_LEVEL` | `info` | API + worker log level (`trace`, `debug`, `info`, `warn`, `error`, `fatal`, `silent`). Logs are JSON lines on stdout: `level`, ISO `time`, `component`, `msg`, extra fields and `err` (with stack) |
| `OPENROUTER_API_KEY` | — | Optional (API + worker), preferred. One key for embeddings and Ask through OpenRouter; wins over the two direct keys below (ADR-044) |
| `OPENAI_API_KEY` | — | Optional (API + worker). Direct OpenAI fallback: enables the semantic arm of search and the embeddings worker; without it search is text-only |
| `ANTHROPIC_API_KEY` | — | Optional (API). Direct Anthropic fallback: the Ask provider (`POST /decks/{id}/ask`) and ingestion; without an Ask key Ask answers 503 and the PWA hides it |
| `ASK_ENABLED` | `false` | Switches Ask on (D385). Ask isn't ready for users yet, so it stays off (503, hidden in the PWA) unless `true` and an Ask key (`OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY`) is set. Ingestion doesn't depend on it |
| `EMBEDDING_MODEL` / `ASK_MODEL` | `text-embedding-3-small` / provider Haiku | Models. `EMBEDDING_MODEL` is the bare OpenAI id (sent to OpenRouter as `openai/<id>`; changing it re-embeds every item through the sweep). `ASK_MODEL` is provider-specific: default `anthropic/claude-haiku-5.5` (OpenRouter) or `claude-haiku-5-5` (Anthropic); any OpenRouter model with forced tool calls works, e.g. `qwen/qwen3.7-flash` (~4× cheaper, for local testing). Add a row to `LLM_PRICES_PER_MTOK` (`ai/llm-calls.ts`) when switching, or `llm_calls` logs cost 0. Both are passed through by Compose |
| `WORKER_CONCURRENCY` | `2` | Concurrent `embed-item` jobs per worker process |
| `HEALTHCHECK_API_URL` / `HEALTHCHECK_WORKER_URL` | — | Healthchecks.io ping URLs (secrets, `https://`), one per process: each heartbeat pings, silence or a `/fail` ping alerts (D342, `infra/README.md` → *Monitoring*). Unset → no pings |
| `EXTRACT_MODEL` / `EXTRACT_ESCALATION_MODEL` | provider Haiku / provider Sonnet | Ingestion models (API + worker). Ingestion is on when an extraction provider is set (`OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY`); otherwise `POST /ingest` answers 503 and the PWA hides sharing. Low-confidence proposals are re-run once on the escalation model |
| `ITEM_CREATE_PER_USER_PER_MINUTE` / `ITEM_CREATE_PER_USER_PER_HOUR` | `2` / `50` | Cards one person may create (failed attempts don't count) per minute and per hour, across all decks (429 beyond). Shares and bulk import have their own caps. Raise both locally for `pnpm search:load` |
| `ITEM_CREATE_PER_ADMIN_PER_MINUTE` / `ITEM_CREATE_PER_ADMIN_PER_HOUR` | `30` / `500` | The same for platform admins, and for owners and maintainers of a communal deck |
| `WRITE_PER_USER_PER_MINUTE` | `30` | Every other signed-in write (edit, archive, favorite, upload…) and every failed card create, per person per minute (in memory; 429 beyond) |
| `INGEST_DAILY_CAP` | `50` | Shares per user and channel per rolling 24 h (429 beyond; all channels together stop at 200) |
| `INGEST_IMPORT_DAILY_CAP` | `500` | Bulk-import rows per user per rolling 24 h (own cap, outside the combined 200); rows beyond are reported refused with the time a slot frees up. Raise it for a seeding session, restart, put it back |
| `SHORTCUT_URL` | — | iCloud link of the published "Share to Gobbit" Shortcut; shown in Settings (`docs/shortcut/README.md`) |
| `LOG_HASH_KEY` | dev key | Key (≥ 32 characters) for the keyed hashes in decision events (`emailHash`, `ipHash`); **required in production**. Rotating it only breaks matching against older logs |
| `SECOND_STEP_KEY` | dev key | Seals authenticator app keys in the database (≥ 32 characters, a different one per environment); **required in production**. Changing it means everyone sets their authenticator app up again (passkeys and recovery codes keep working) |
| `SENSITIVE_SECOND_CHECK_WINDOW` | `4` | Whole hours, 1 to 24, after a second step during which a sensitive change is made without asking again; any other value stops the start |
| `REGISTRATION_MODE` | `waitlist` | `waitlist` closes sign-up: an unknown address asking for a sign-in link joins the waitlist instead; invitees still get accounts. `open` lets anyone sign up (logged at `warn` in production) |
| `WAITLIST_JOIN_PER_IP_PER_HOUR` | `10` | Waitlist joins and confirms per IP per hour (in memory; 429 beyond) |
| `WAITLIST_JOIN_PER_EMAIL_PER_HOUR` | `3` | Waitlist joins per address per hour (`rate_limit_counters`; 429 beyond) |
| `ANALYTICS_SITE_ID` | — | Umami website id (UUID). Set → the landing page, public pages, share previews and (for signed-in members, lazily) the app load the same-origin tracker `/stats/script.js` and send route patterns, the member id and four content events only (ADR-066); unset → no tracker anywhere (`infra/README.md` § Landing analytics) |
| `PLATFORM_ADMINS` | — | Comma-separated emails of platform admins (`/admin/*`, e.g. the waitlist screen); everyone else gets 404. Empty logs `admin.config` at `warn` in production |
| `WAITLIST_INVITE_TTL_DAYS` | `7` | Days a waitlist invite's sign-in link stays valid |
| `INVITE_LINKS_WAITING_MAX` | `10` | Most waiting invite links per deck (052, D475); creating one more is refused until one is used, revoked or expires |
| `REMINDER_MAX_DEADLINE_DAYS` | `1825` | Furthest reminder deadline from now, in days (may only lower the default) |
| `REMINDER_MAX_SHOW_BEFORE_DAYS` | `365` | Longest reminder show-before period, in days (may only lower the default) |
| `REMINDER_RESOLUTION_MAX` | `600` | Longest reminder resolution note, in characters (may only lower the default) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | — | Web push for due reminders (D296); all three or none. Generate with `pnpm dlx web-push generate-vapid-keys`; the subject is `mailto:` or `https://`. Unset → email only |
| `NOTIFY_MAX_ATTEMPTS` | `5` | Delivery attempts per reminder notification before it is marked failed |
| `NOTIFY_RETRY_BASE_SECONDS` | `60` | Base of the exponential retry delay for a failed delivery |
| `REMINDER_SWEEP_BATCH` | `200` | Due reminders and event notices planned, and deliveries sent, per `reminder-sweep` tick (every minute) |
| `EVENT_NOTIFY_TIMES_MAX` | `3` | Most notify-before times per event (may only lower the default) |
| `EVENT_NOTIFY_BEFORE_MAX_DAYS` | `365` | Longest notify-before period, in days (may only lower the default) |
| `EVENT_START_MAX_DAYS` | `1826` | Furthest event start from now, in days (may only lower the default) |
| `EVENT_LOCATION_MAX` | `200` | Longest event location, in characters (may only lower the default) |
| `EVENT_ALLDAY_NOTICE_HOUR` | `9` | Hour (0–23, in the event's zone) at which all-day event notices are sent |
| `EVENT_NOTICE_GRACE_MINUTES` | `5` | How late after an event's start a notice may still be sent (after downtime) |
| `INGEST_DEFAULT_TIME_ZONE` | `UTC` | IANA zone for shared events whose share carries no `timeZone`; an unknown zone stops boot |
| `INGEST_EMAIL_DOMAIN` / `RESEND_WEBHOOK_SECRET` | — | Email-in (D104, off by default). On only when both and `RESEND_API_KEY` are set: mail to `<token>@INGEST_EMAIL_DOMAIN` becomes a share via the Resend inbound webhook |
| `COOKIE_DOMAIN` | — (host-only) | Session cookie domain |
| `COOKIE_SECURE` | `true` | `Secure` cookie flag; set `false` on plain-HTTP local dev |
| `CORS_ORIGINS` | — | Comma-separated origins allowed for credentialed CORS and CSRF |
| `MAIL_PROVIDER` | `console` | `console` (links logged), `resend` or `smtp` (the e2e stack's mailbox, 047) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | — | Google sign-in (D544). Both or neither (startup fails on one); Google is off unless both are set. OAuth client: consent screen External and published, scopes `openid email`, redirect URI `${API_URL}/auth/google/callback` |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ZONE_ID` | — | Custom deck domains (062). Optional; the feature is off without them. One zone and one token per environment, never shared or copied (D616); the token needs "SSL and Certificates: Edit" on that zone only. Secret |
| `CLOUDFLARE_API_URL` | `https://api.cloudflare.com/client/v4` | Optional; changed only for the e2e stand-in |
| `GOOGLE_ISSUER_URL` | `https://accounts.google.com` | Optional; changed only for the e2e stand-in; must be https unless `COOKIE_SECURE=false` |
| `METRICS_PORT` | — | Port of the internal Prometheus listener (D561); unset means none. Compose sets `9464` for `api` and `worker`; never published |
| `RESEND_DAILY_LIMIT` / `RESEND_MONTHLY_LIMIT` | `100` / `3000` | Mail limits for the usage gauges (D565) |
| `CLOUDINARY_CREDITS_LIMIT` | `25` | Cloudinary credits per month, used when the Admin API reports none |
| `MODEL_DAILY_BUDGET_USD` | — | Daily model budget for the "percent used" gauge; unset means no limit gauge |
| `OPENROUTER_MANAGEMENT_KEY` | — | Worker only; reads the OpenRouter credit balance, the call is skipped without it |
| `GRAFANA_METRICS_URL` / `GRAFANA_METRICS_USER` | — | Production server only (`/opt/gobbit/.env`): address and account number metrics are sent to (068, [`infra/README.md` § Production monitoring](infra/README.md#production-monitoring-068-adr-101)) |
| `GRAFANA_LOGS_URL` / `GRAFANA_LOGS_USER` | — | Production server only: address and account number log lines are sent to (068) |
| `GRAFANA_CLOUD_TOKEN` | — | Production server only, secret: Grafana Cloud token that can only add metrics and logs; also the monitoring on switch (068) |
| `RESEND_API_KEY` / `MAIL_FROM` | — | Required when `MAIL_PROVIDER=resend`; `smtp` also needs `MAIL_FROM` |
| `SMTP_URL` | — | Required when `MAIL_PROVIDER=smtp`, e.g. `smtp://mailpit:1025` |
| `MAGIC_LINK_PER_IP_PER_HOUR` / `CALLBACK_PER_IP_PER_HOUR` | `20` / `30` | Magic-link requests and callbacks per client IP per hour (the e2e stack raises them, D435) |
| `ALLOW_CONSOLE_MAIL` | `false` | Must be `true` to use the console mailer in production |
| `LINK_IMAGE_TRIES` | `3` | Preview image candidates the `link-snapshot` job tries per card before dropping the image (D349) |
| `LINK_ARTICLE_IMAGE_MIN_PX` | `300` | Smallest stated width of an in-article image used as a link preview (D344) |
| `LINK_LOOKUP_TIMEOUT_MS` | `2500` | Timeout of a YouTube/TikTok/Vimeo oEmbed lookup for a link preview (D345) |
| `MEDIA_MAX_BYTES_PDF` | `10485760` | Largest PDF a member can upload, in bytes (045, D393) |
| `MEDIA_MAX_BYTES_AUDIO` | `15728640` | Largest audio file a member can upload, in bytes (045, D393) |
| `MEDIA_MAX_BYTES_VIDEO` | `26214400` | Largest video a member can upload, in bytes; at most 100 MB (single-request uploads, 045, D393) |
| `MEDIA_VERIFY_BATCH` | `200` | Uploads the daily `media-sweep` checks against Cloudinary per run (045, D390) |
| `INGEST_MAX_BYTES_PDF` | `10485760` | Largest PDF a share may carry, in bytes; at most 25 MB (045, D393) |
| `INGEST_MAX_BYTES_AUDIO` | `15728640` | Largest audio file a share may carry, in bytes (045, D393) |
| `INGEST_MAX_BYTES_VIDEO` | `25165824` | Largest video a share may carry, in bytes (045, D393) |
| `MAGIC_LINK_TTL_MINUTES` | `15` | Sign-in link lifetime |
| `INVITE_TTL_DAYS` | `7` | Invite link lifetime |
| `MEMBER_INVITE_TTL_DAYS` | `30` | Days a typed or username invite to an existing account stays valid (055); link invites use `INVITE_TTL_DAYS` |
| `USERNAME_HOLD_DAYS` | `30` | Days a released username stays reserved for its previous owner (046) |
| `PROFILE_LOOKUP_RATE_PER_HOUR` | `30` | Profile lookups per member per hour (046) |
| `PROFILE_UPDATE_RATE_PER_HOUR` | `30` | Profile saves per member per hour (046) |
| `SESSION_TTL_DAYS` | `90` | Sliding session lifetime |
| `CLIENT_IP_HEADER` | — (socket address) | Header with the real client IP behind a proxy (e.g. `cf-connecting-ip`) |
| `SEED_OWNER_EMAIL` / `SEED_OWNER_NAME` | — | Owner created by `pnpm db:seed` (email required; local development only) |
| `GIT_SHA` | — | Commit the image was built from (set by the Docker build in CI); reported by `/health` as `commit` |
| `SMOKE_SESSION_TOKEN` | — | Local: optional ≥32-char owner bearer the seed creates (`openssl rand -base64 32`), for `apps/api/api.http`. e2e does not read it |
| `DB_PORT` | `5432` | Mapped database port in Compose |
| `API_PORT` | `3000` | Mapped API port in Compose |
| `WEB_PORT` | `8080` | Mapped web port in Compose (local overlay) |
| `API_IMAGE_TAG` / `WEB_IMAGE_TAG` | `latest` | Deployed image tags (base Compose file) |

## Commands

| Command | Purpose |
|---------|---------|
| `pnpm dev` | API (tsx watch, :3000), embeddings worker and web (Vite, :5173) together |
| `pnpm dev:api` / `pnpm dev:web` | One of the two |
| `pnpm build:web` | Build the Reader PWA to `apps/web/dist` |
| `pnpm budget` | Check initial JS ≤ 150 KB gzip (after `build:web`) |
| `pnpm api:openapi` | Regenerate `packages/api-client` (OpenAPI document + types) after changing API routes |
| `pnpm og:static` | Re-render the share/landing images, logo, PWA icons and favicon into `apps/web/public` and `docs/brand` (commit the result) |
| `pnpm lint` | Run ESLint |
| `pnpm format` | Format with Prettier |
| `pnpm format:check` | Check formatting |
| `pnpm typecheck` | TypeScript strict check (no emit) |
| `pnpm test` | Unit, web and integration tests (Vitest) |
| `pnpm test:unit` | Unit tests only |
| `pnpm test:int` | Integration tests (requires Docker) |
| `pnpm test:coverage` | Coverage report (unit + api layers) |
| `pnpm test:e2e` | Playwright e2e on a throwaway Compose stack (needs Docker, Compose ≥ 2.24; flags `--no-build --keep --clean`) |
| `pnpm post-deploy-check <origin> --sha <commit>` | No-identity probe of a deployed instance (GET only) |
| `pnpm test:search` | Search recall eval over the fixture deck (requires Docker; hybrid part needs the committed embedding cache) |
| `pnpm test:search:update` | Same, filling missing vectors in `search-embeddings.json` with the real API (needs `OPENROUTER_API_KEY` or `OPENAI_API_KEY`; commit the file) |
| `pnpm media:reconcile` | List Cloudinary images tagged `editor`/`ingest` under `CLOUDINARY_ROOT_FOLDER` that have no `assets` row (dry run; `-- --delete` removes them). Needs `CLOUDINARY_URL` and `DATABASE_URL` |
| `pnpm job:run <queue>` | Enqueue one job on a named pg-boss queue (e.g. `media-sweep`, `link-check-sweep`, `erase-accounts`, `domain-check-pending`, `domain-check-active`) for the running worker, which picks up a scheduled queue's job within 30 s |
| `pnpm links:snapshot-backfill` | Enqueue `link-snapshot` for existing link cards whose preview image isn't stored yet (run once after deploying 014; needs `DATABASE_URL`, the worker needs `CLOUDINARY_URL`) |
| `pnpm links:image-backfill [--dry-run] [--host-spacing 60]` | Enqueue `link-snapshot` for existing link cards with text but no picture, spaced per host (run once after deploying 041; needs `DATABASE_URL` and, unless `--dry-run`, `CLOUDINARY_URL`) |
| `pnpm search:load` | Create/fill a `search-demo` deck with the fixture cards through the API (`--deck`, `--base-url`/`BASE_URL`, `--token`/`SMOKE_SESSION_TOKEN`) |
| `pnpm import:notes <file> --deck <slug>` | Import a notes file (`.txt` lines, `.md`, `.csv`) as proposed cards through the API (`--format`, `--label`, `--no-strict`, `--dry-run`: per-category counts and problems, exit 1 on any, writes nothing; `--deck`/token then optional); needs `GOBBIT_API_URL` and `GOBBIT_TOKEN` (an owner or maintainer session that has passed the second step, see [Importing notes](#importing-notes-phase-8)) unless `--dry-run`. A row's cover or image/file path is relative to the notes file and is uploaded to Cloudinary through the deck's signed upload before the import (`--dry-run` only checks the files); format: [docs/design/ingestion.md](docs/design/ingestion.md#import-format) |
| `pnpm search:query "<q>"` | Print search hits (why, score) for a deck, same options |
| `pnpm db:generate` | Generate migrations with drizzle-kit |
| `pnpm db:migrate` | Run pending migrations |
| `pnpm db:rollback` | Rollback latest migration |
| `pnpm db:seed` | Upsert the owner account/user from `SEED_OWNER_EMAIL` (local development only; refuses `NODE_ENV=production`) |
| `pnpm compose:up` | Build and start the local stack (base + `docker-compose.local.yml`) |
| `pnpm compose:down` | Tear down docker-compose services |

## Running the Full Stack

To run the entire stack (database + API + web image) with Docker Compose:

```bash
pnpm compose:up
```

`compose:up` layers `infra/docker-compose.local.yml` over the base file: it builds both images from source, publishes the DB, the API and the web image on `127.0.0.1` (web on **http://localhost:8080**, with `API_URL=http://localhost:8080/api`), runs the API with `NODE_ENV=development` (so `CLOUDINARY_URL` is optional) and relaxes the production defaults for plain HTTP (`COOKIE_SECURE=false`, console mailer allowed — sign-in links appear in `docker compose -f infra/docker-compose.yml logs api`). The base `infra/docker-compose.yml` is what the deployed host runs: no host ports, `COOKIE_SECURE=true` and no console mail by default, no database service (`DATABASE_URL` points at the shared database, D67). The local Postgres lives only in `docker-compose.local.yml`. The API container runs migrations on startup; a `worker` service (same API image, `worker` entrypoint) starts after the API is healthy and embeds cards when `OPENROUTER_API_KEY` or `OPENAI_API_KEY` is set, with a heartbeat-file healthcheck. Seed the owner user from the host (uses `.env`, `SEED_OWNER_EMAIL` required):

```bash
pnpm db:seed
```

The local database, user and default password are `gobbit` (they were `pb` before 027). A Compose volume created with the old names won't accept the new user: run `pnpm compose:down -v` once (this deletes the local data), update `DATABASE_URL` and `POSTGRES_PASSWORD` in your `.env` from `.env.example`, then `pnpm compose:up` and seed again.

The `web` service carries the Traefik labels for the deployed setup (router `gobbit`, ``Host(`${PUBLIC_HOST}`)`` → `web:80`) and joins `dokploy-network`; its Caddy routes `/api/*` (stripped), `/s/*`, `/p/*`, `/sitemap.xml` and `/robots.txt` to the API. The API is internal only.

The app is at `http://localhost:8080`; the API is also published directly at `http://localhost:3000`.

## End-to-end tests

E2E is self-contained (047): it needs Docker with Compose ≥ 2.24 and nothing else — no running stack, no seed, no token, no environment variable. `pnpm test:e2e` builds both images from the working tree, starts a throwaway Compose project (`gobbit-e2e-<ts>-<rand>`: Postgres, API, worker, web, a Mailpit mailbox, Umami, a `fake-cloudflare` stand-in for custom domains) on free loopback ports, runs Playwright, and removes the project and its volumes afterwards (also on Ctrl-C). Every test signs in as its own fresh user through the real magic link, so tests run in parallel and share nothing.

```bash
pnpm test:e2e                          # whole suite
pnpm test:e2e --grep @smoke            # smoke tier
pnpm test:e2e tests/full               # full tier (by folder: not every spec carries @full)
pnpm test:e2e --no-build               # reuse already built images
pnpm test:e2e --keep                   # leave the stack up for debugging
pnpm test:e2e --clean                  # remove every gobbit-e2e-* project and exit
```

Other arguments go to Playwright. Exit codes: 0 passed, 1 tests failed, 2 Docker or Compose version missing, 3 the stack did not start (`e2e/.stack/stack.log`). Install the browser once with `pnpm --filter e2e exec playwright install chromium`. Details: [docs/design/testing.md](docs/design/testing.md) and [infra/README.md](infra/README.md).

### On every PR (CI)

The `e2e` job in `ci.yml` runs `pnpm test:e2e --grep @smoke --retries=1` with an empty environment; the `full` job in `e2e-full.yml` (nightly on `main`, or PR label `e2e:full`) runs `tests/full`; a failing night opens or updates one `nightly-e2e` issue and a passing night closes it. On `main` the image and deploy jobs wait for `e2e`. On failure the run uploads `e2e-isolated-report` (`e2e-full-isolated-report` for the full job): the Playwright report, traces and the stack logs.

### After a deploy

`smoke.yml` runs `pnpm post-deploy-check <origin> --sha <commit>`: GET requests only, no identity and no secret. It waits for `/health` and `/version.json` to report the commit, then checks the landing form and an anonymous refusal. Run it by hand the same way against any instance.

## Deployment

### How a push reaches the box

```
push to main → CI (tests, client drift, web build + budget; e2e: @smoke against a throwaway Compose stack built from the commit)
             → image job (matrix api, web): build with GIT_SHA, push ghcr.io/gobbit-app/service/{api,web}:{latest,<sha>}
             → deploy job: POST $DOKPLOY_DEPLOY_WEBHOOK (titled "<commit subject> — <sha7>") → Dokploy pulls both images, restarts the Compose project
             → smoke.yml waits until /api/health and /version.json report commit = <sha>, then runs `pnpm post-deploy-check`
```

- **Manual deploy:** Actions → **CI** → **Run workflow** on `main` (or `gh workflow run ci.yml --ref main`). It runs the same pipeline for the current `main` head: tests, images, Dokploy webhook, then smoke. Run on any other branch, it only runs the tests.
- **Production:** the flow above deploys staging. Production changes only through Actions → **Deploy production** → **Run workflow**, which ships the images staging is running; **Reload production** applies a changed server `.env` without a deploy (ADR-099, [`infra/README.md` § Production](infra/README.md#production-adr-099)). With the `Production` environment secrets `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN` set, it then applies that commit's dashboard and alert rules (071, [§ Production monitoring](infra/README.md#production-monitoring-068-adr-101)).
- **Docs/plan-only changes skip CI:** a `changes` job (`dorny/paths-filter`) runs first. If every changed file is `*.md`, under `docs/`, a plan file (`specs/`, `plans/`, `.specify/`, `.claude/`), an issue template, `LICENSE` or `apps/api/api.http`, then test, e2e, image and deploy are skipped (reported as skipped, which passes required checks), and smoke is skipped because nothing was deployed. PRs compare against their base; pushes to `main` compare against the last commit CI passed on `main`, so code from a cancelled or failed run still ships with the next push. Manual runs always do everything.

- **Images:** `ghcr.io/gobbit-app/service/api` and `ghcr.io/gobbit-app/service/web`, tagged `latest` and the full commit SHA. The base Compose file runs `${API_IMAGE_TAG:-latest}` / `${WEB_IMAGE_TAG:-latest}` with `pull_policy: always`. If the GHCR packages are private, give Dokploy registry credentials for `ghcr.io`.
- **Base images:** API `node:22-slim`; web built on `node:22-slim`, served by `caddy:2-alpine` (`apps/web/Caddyfile`: routing, cache headers, CSP). The web image serves `/version.json` with its commit.
- **Health check:** `GET /health` → `{ ok, db_ms, migration, commit }`; `commit` is the `GIT_SHA` build arg.
- **Database:** a shared Postgres outside the Compose project (see [Shared database](#shared-database-d67) below).
- **Migrations:** Automatic on container startup via `docker-entrypoint.sh`, against `DATABASE_URL`. The container exits if it's unset or the database is unreachable, and Docker restarts it.
- **Networking:** only `web` joins Dokploy's external `dokploy-network` (label `traefik.docker.network=dokploy-network`), where Traefik and the shared `cloudflared` Compose service run. The tunnel's public hostname `gobbit.niranhome.win` points at Traefik; Traefik sends the whole host to `web:80`, and Caddy forwards `/api`, `/s`, `/p`, `/sitemap.xml` and `/robots.txt` to `api:3000` on the project network (D51).
- **No seed on the box:** the deployed database starts empty. Sign in by magic link as the owner (the first sign-in creates the user), then, if you want `api.http`, mint a bearer (below).
- **Logs:** the `api` container logs one line per request (`[api] GET /decks/… 200 12ms <requestId>`; no query strings, `/health` skipped). Embedding activity is in the separate `worker` container: `[worker] embed <itemId> → embedded (Nms)` per job, plus failures and sweep counts.
- **Backups:** see `infra/README.md`.

### Shared database (D67)

Postgres is not part of the Compose project. The API connects to a shared Postgres (with pgvector) that other services also use, each with its own database and role. Today that is a Dokploy-managed database reached over the home network; later it may be a cloud provider. Only `DATABASE_URL` changes.

One-time setup on the shared instance (Dokploy → **Create Service → Database → PostgreSQL**, image `pgvector/pgvector:pg18` or another pgvector tag). As its superuser:

```sql
CREATE ROLE gobbit LOGIN PASSWORD '<strong password>';
CREATE DATABASE gobbit OWNER gobbit;
REVOKE CONNECT ON DATABASE gobbit FROM PUBLIC;
\c gobbit
-- The app role can't create these (superuser only); migration 0000 then finds them and skips.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

The `gobbit` role owns its database (and, on Postgres 15+, its `public` schema), so migrations can create tables and the `drizzle` schema. It cannot touch other services' databases.

**Reaching it:** give the Dokploy database an **External Port** (e.g. `5433`). Then set `DATABASE_URL=postgres://gobbit:<pw>@<box LAN IP>:5433/gobbit`. This works from the Gobbit containers on the same box and from any machine on the LAN. Don't port-forward it on the router. Docker-published ports bypass `ufw`, so the router (NAT) is what keeps it LAN-only.

**Leaving the LAN (cloud DB, or another site):** append `?sslmode=verify-full` (node-postgres also treats `require` as `verify-full`). This works as is with providers whose certificates chain to a public CA (Neon, Supabase, Crunchy, …). A provider with a private CA (e.g. RDS) also needs its CA bundle in the image and `sslrootcert=<path>`. For a self-hosted DB, prefer a private network (Tailscale/WireGuard) over a public port.

The API's `/health` reports `db_ms`, which is a quick way to see the network round-trip.

### Environment Variables (Production)

Every non-secret value (`API_URL`, `APP_URL`, `MAIL_PROVIDER=resend`, `MAIL_FROM`, `CLIENT_IP_HEADER=cf-connecting-ip`, `NODE_ENV=production`) is a default in `infra/docker-compose.yml` (D52). New or newly required variables are listed per change in `CHANGELOG.md`; check it before each deploy. Dokploy holds only the secrets:

- `DATABASE_URL` – the `gobbit` database on the shared Postgres, e.g. `postgres://gobbit:<pw>@<box LAN IP>:5433/gobbit` (add `?sslmode=verify-full` off the LAN)
- `RESEND_API_KEY`
- `CLOUDINARY_URL` – the API refuses to start in production without it; it also signs the editor's photo uploads (browser → `api.cloudinary.com`, allowed by the web CSP)
- `OPENROUTER_API_KEY` (API + worker) – optional, preferred: enables embeddings, Ask and ingestion. Direct fallbacks: `OPENAI_API_KEY` (API + worker, embeddings) and `ANTHROPIC_API_KEY` (API + worker, Ask and ingestion). Without them search is text-only, Ask is off and sharing is hidden. Ask also needs `ASK_ENABLED=true` (a plain value, default off)
- `RESEND_WEBHOOK_SECRET` – only for email-in, together with `INGEST_EMAIL_DOMAIN` (a plain value; see *Sharing into Gobbit*)
- `LOG_HASH_KEY` – ≥ 32 random characters (`openssl rand -hex 32`); the API refuses to start in production without it. Keys the `emailHash`/`ipHash` fields of decision events
- `SECOND_STEP_KEY` – ≥ 32 random characters (`openssl rand -hex 32`), a different one per environment; the API refuses to start in production without it. Seals authenticator app keys in the database

**Reading logs**: the API and the worker write one JSON object per line, so filter them with `jq`. For example `docker logs apps-gobbit-<id>-api-1 | jq 'select(.level=="error" or .level=="warn")'`, or `jq 'select(.component=="media")'` for photo uploads. At boot the API logs `cloudinary credentials ok`, or an error saying the credentials were rejected. A photo upload that Cloudinary refuses shows up as `browser upload to cloudinary failed`, with Cloudinary's status and message.

Optional overrides: `LOG_LEVEL`, `SENSITIVE_SECOND_CHECK_WINDOW` (hours, 1–24, default 4), `CLOUDINARY_ROOT_FOLDER`, `API_IMAGE_TAG`, `WEB_IMAGE_TAG`, `PUBLIC_HOST`, `TRAEFIK_ENTRYPOINT`, `EXTRACT_MODEL`, `EXTRACT_ESCALATION_MODEL`, `INGEST_DAILY_CAP`, `ITEM_CREATE_PER_*`, `WRITE_PER_USER_PER_MINUTE`, `SHORTCUT_URL`, `INGEST_EMAIL_DOMAIN`, `REGISTRATION_MODE`, `WAITLIST_JOIN_PER_IP_PER_HOUR`, `WAITLIST_JOIN_PER_EMAIL_PER_HOUR`, `PLATFORM_ADMINS`, `WAITLIST_INVITE_TTL_DAYS`, `INVITE_LINKS_WAITING_MAX`, `ANALYTICS_SITE_ID`, `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` (web push), `ANALYTICS_UPSTREAM` (defaults to the shared Umami's container, D341), `HEALTHCHECK_API_URL`/`HEALTHCHECK_WORKER_URL` (alerts, D342), `LINK_IMAGE_TRIES`/`LINK_ARTICLE_IMAGE_MIN_PX`/`LINK_LOOKUP_TIMEOUT_MS` (link previews, 041), `METRICS_PORT`, `RESEND_DAILY_LIMIT`/`RESEND_MONTHLY_LIMIT`, `CLOUDINARY_CREDITS_LIMIT`, `MODEL_DAILY_BUDGET_USD`, `OPENROUTER_MANAGEMENT_KEY` (metrics, 059), `MEDIA_MAX_BYTES_PDF`/`MEDIA_MAX_BYTES_AUDIO`/`MEDIA_MAX_BYTES_VIDEO`/`MEDIA_VERIFY_BATCH` and `INGEST_MAX_BYTES_PDF`/`INGEST_MAX_BYTES_AUDIO`/`INGEST_MAX_BYTES_VIDEO` (media cards, 045).

### GitHub Actions

`.github/workflows/smoke.yml` runs `pnpm post-deploy-check` after each deploy (no secret; see End-to-end tests above):

```yaml
- run: pnpm post-deploy-check "${API_BASE_URL%/api}" --sha "$DEPLOY_SHA"
```

Optional secret: `DOKPLOY_DEPLOY_WEBHOOK` (the Compose service's deploy webhook URL; without it the image is pushed but Dokploy is not told). The Dokploy Compose service must have **Autodeploy** enabled, otherwise the webhook answers 400 "Automatic deployments are disabled for this compose" and the deploy job fails.
Required variable: `API_BASE_URL` (`https://gobbit.niranhome.win/api`). Optional: `SMOKE_RUNNER` (defaults to `ubuntu-latest`; set to `self-hosted` if the API is only reachable privately).

The post-deploy job is **skipped until `API_BASE_URL` is set**, so the workflow stays green before a deployment exists.

CI (`ci.yml`) runs on GitHub-hosted `ubuntu-latest`, so pull requests from forks never execute on private machines. Workflows take the pnpm version from `packageManager` in `package.json` and the Node version from `.nvmrc`.

**Note:** the shared database, the tunnel route, the Dokploy project and its backup schedule (Phase 0 steps 2, 5–7) are not set up yet; the repo side is ready.

## API Overview

### Routes

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | System health, latest migration tag and running commit |
| **Auth** |
| `POST` | `/auth/magic-link` | Email a sign-in link (always `200 { ok: true }`; rate limited) |
| `GET` | `/auth/callback` | Consume a sign-in/invite link, set session cookie, redirect |
| `POST` | `/auth/token-exchange` | From a cookie-authenticated request, mint a new bearer session (token shown once) |
| `POST` | `/auth/logout` | End the current session |
| `POST` | `/auth/logout-all` | End all of the user's sessions |
| `GET` | `/me` | Current user and their decks with roles |
| **Decks** |
| `GET` | `/decks` | List user's decks |
| `POST` | `/decks` | Create deck |
| `GET` | `/decks/{id}` | Get deck (by id or slug) |
| `PATCH` | `/decks/{id}` | Update deck (`isPublic` needs an owner; 403 `/problems/owner-required` for a maintainer) |
| `DELETE` | `/decks/{id}` | Soft-delete deck (owner) |
| **Members** |
| `GET` | `/decks/{id}/members` | List members (owner implicit first, pending included) |
| `POST` | `/decks/{id}/invites` | Invite by email with a role (201 new / 200 resend) |
| `PATCH` | `/decks/{id}/members/{userId}` | Change an accepted member's role (owners; 409 for your own role, account owners, pending invites and the last co-owner) |
| `DELETE` | `/decks/{id}/members/{userId}` | Remove a member |
| **Categories** |
| `GET` | `/decks/{id}/categories` | List categories |
| `POST` | `/decks/{id}/categories` | Create category |
| `PATCH` | `/decks/{id}/categories/{categoryId}` | Rename a category or change its visibility (owner/maintainer; the slug never changes) |
| **Items** |
| `GET` | `/decks/{id}/items` | List items (with cursor pagination); `?status=deleted` lists cards deleted in the last 30 days (owner/maintainer); `?flag=link` lists link cards flagged dead or changed (`item.update`); `?flag=to-check` lists cards not checked for six months (`item.publish`) |
| `POST` | `/decks/{id}/items` | Create item |
| `GET` | `/items/{id}` | Get item |
| `PATCH` | `/items/{id}` | Update item |
| `DELETE` | `/items/{id}` | Soft-delete item (owner/maintainer; undo within 30 days) |
| `POST` | `/items/{id}/archive` | Archive item (owner/maintainer/editor; hidden from lists and search) |
| `POST` | `/items/{id}/restore` | Restore an archived item to published (keeps `verifiedAt`) |
| `POST` | `/items/{id}/still-correct` | Mark a published card as still correct, at most once a UTC day (owner/maintainer) |
| `POST` | `/items/{id}/undelete` | Undo a delete within 30 days (410 `/problems/undo-expired` after) |
| `POST` | `/items/{id}/link-check` | Check a link card now and return it (`item.update`; 10/hour per user; never marks a link dead on its own) |
| `DELETE` | `/items/{id}/link-check/flag` | Dismiss a link card's dead/changed note until its status changes (`item.update`; 404 without a flag) |
| **Search** |
| `GET` | `/decks/{id}/search?q=&limit=` | Hybrid search over visible, published cards (`why`: text / semantic / both) |
| `POST` | `/decks/{id}/ask` | Short answer citing the deck's cards (needs `ASK_ENABLED=true` and `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY`; 30/hour per user) |
| **Media** |
| `POST` | `/decks/{id}/media/sign` | Signed parameters for one direct browser → Cloudinary photo upload (`item.create`; folder `<root>/items/<deckId>`; 60/hour per user; 503 without `CLOUDINARY_URL`) |
| `POST` | `/decks/{id}/media/assets` | Record a finished browser upload: Cloudinary's signed answer (`publicId`, `version`, `signature`, dimensions, bytes, format) is verified and the image is registered for the deck (`item.create`; 60/hour per user; 201 new, 200 repeat, 422 bad signature / wrong folder / other deck; 503 without `CLOUDINARY_URL`). Image cards may only reference recorded images |
| `POST` | `/decks/{id}/media/upload-failures` | The browser reports a refused Cloudinary upload (`status`, `message`, `fileType`, `fileBytes`); logged as a `warn` line, nothing stored (`item.create`; 30/hour per user; 204) |
| `POST` | `/decks/{id}/link-preview` | Title, description and image of a URL through the SSRF-guarded fetcher; `{ preview: null }` on any failure (`item.create`; 30/hour per user; cached 1 h) |
| **Ingestion** |
| `POST` | `/ingest` | Share a URL/text/≤ 3 images (JSON or multipart) into a deck; `202 { id, status }`. Session or `ing_` ingest token |
| `GET` | `/ingest/{id}` | Job status and debug view (sharer or deck publisher) |
| `GET` | `/me/ingest-tokens` | List your ingest tokens (prefix only) |
| `POST` | `/me/ingest-tokens` | Create an ingest token (shown once; max 5) |
| `DELETE` | `/me/ingest-tokens/{id}` | Revoke an ingest token |
| `GET` | `/decks/{id}/shares` | Your own shares on the deck (last 30 days, ≤ 50, newest first) |
| `GET` | `/shares/{id}` | One of your shares (state, reason, card) |
| `POST` | `/shares/{id}/retry` | Retry a failed share in place (sharer only; ≤ 3 retries; counts toward the daily cap) |
| `GET` | `/decks/{id}/review?source=` | Proposals awaiting review (needs `item.publish`; `source` = an import label) |
| `GET` | `/decks/{id}/review/count` | Number of proposals (header pill) |
| `POST` | `/decks/{id}/review/publish` | Publish up to 50 proposals at once; duplicates and updates are skipped (`needs-decision`) |
| `POST` | `/decks/{id}/imports` | Import ≤ 100 parsed notes as proposals under a label (owners and maintainers; 150 rows a day per user) |
| `POST` | `/items/{id}/publish` | Publish a proposal as new, or apply it as an update to its duplicate |
| `POST` | `/items/{id}/discard` | Discard a proposal |
| `GET` | `/decks/{id}/events?itemId=&cursor=&limit=` | Activity log, newest first (owners and maintainers; `limit` ≤ 50) |
| `POST` | `/webhooks/resend/inbound` | Resend inbound mail (Svix-signed; only when email-in is configured; not in OpenAPI) |
| **Public (no auth)** |
| `GET` | `/public/{slug}` | A public deck's name, kind and public categories with card counts |
| `GET` | `/public/{slug}/items?category=&cursor=&limit=` | Published cards in public categories, newest first (`limit` ≤ 50) |
| `GET` | `/public/{slug}/items/{itemId}` | One public card (allow-listed fields only) |
| `GET` | `/public/{slug}/search?q=&limit=` | Hybrid search over public cards (`limit` ≤ 20; 120/hour per IP; `semantic: false` once the anonymous embedding budgets are spent) |
| **Favorites** |
| `POST` | `/items/{id}/favorite` | Add to favorites |
| `DELETE` | `/items/{id}/favorite` | Remove from favorites |
| **Reactions** |
| `PUT` | `/items/{id}/reactions/{kind}` | Add your Like or Useful (`like`, `useful`; members of shared and communal decks) |
| `DELETE` | `/items/{id}/reactions/{kind}` | Take it back |

### Sharing into Gobbit (Phase 5)

Shares become **proposed** cards; a publisher approves them under **Review** in the deck. Ingestion needs an extraction provider key (see the env table) and the worker running.

- **Your shares**: every member who can share opens **Your shares** from the deck (beside **Paste**) (`/d/<slug>/shares`) to follow their shares of the last 30 days: processing, waiting for review, published, not added, or failed with a plain reason and **Try again** (up to 3 times, while the content is kept) or **Paste it again**. The "Sent" screen shows the same live state. Publishers always see **Review** in the deck header, even when the queue is empty.
- **Publish shares directly**: an owner (or co-owner) can turn on **Publish shares from publishers directly** in the deck's settings (on by default for your personal deck). A share by a member who can publish then skips review, unless it has no category, looks like a card the deck already has, or the duplicate check failed; those still go to review with the reason shown. Shares by editors always go to review, as do a maintainer's or owner's shares in a shared or communal deck from a token or session without a passed [second step](./docs/design/auth.md#second-step-072-adr-104).
- **Smart share is per person and off by default**: only members switched on (and platform admins) get model-written cards from a share; everyone else gets a best-effort card from the page's own data, with no model call. Switching curators on and the rest of the runbook: [`docs/design/ingestion.md`](./docs/design/ingestion.md#smart-share-and-best-effort).
- **When a share fails**, the worker logs one line, `ingest job failed`, with `jobId`, `deckId`, `channel`, `attempts` and `failureCode` (never the shared content); `GET /api/ingest/<jobId>` shows the full error to the sharer or a publisher.

- **Android**: install the PWA, then share from any app to *Gobbit*; pick the deck and send. The deck page's **Paste** button does the same for copied text or links.
- **iPhone**: create an ingest token in **Settings** (gear in the header), then add the *Share to Gobbit* Shortcut and paste the token when asked. Building and publishing the Shortcut (and setting `SHORTCUT_URL`): [`docs/shortcut/README.md`](./docs/shortcut/README.md).
- **Social posts**: Instagram, Facebook, Threads, TikTok, X and LinkedIn hide their pages from servers, so share the post's **caption and image** along with the link (the share sheet usually does). The card keeps them, shows the site's name, and is never link-checked. In the editor, **Add photo** puts your own picture on any link card.
- **Email (optional)**: each token also has an address `<token without ing_>@INGEST_EMAIL_DOMAIN`, shown once with the new token. Setup: Resend → *Receiving* (domain + MX records) → *Webhooks*: endpoint `https://<host>/api/webhooks/resend/inbound`, event `email.received`; set `INGEST_EMAIL_DOMAIN`, `RESEND_WEBHOOK_SECRET` (the `whsec_…` signing secret) and `RESEND_API_KEY`, then redeploy. Details in the same doc.

### Importing notes (Phase 8)

Owners and maintainers open **Import** in the deck header (`/d/<slug>/import`) to paste notes or pick a `.txt`, `.md` or `.csv` file: one note per line (`Title — text`, or a lone link), Markdown (headings become categories) or CSV with `title`, `body`, `url` and `category` columns. To say when a note was last checked, add `as-of: 2024-05` under its `##` heading (card-per-section Markdown) or in a CSV `as-of` column; the card then reads "Last checked May 2024". The preview shows every note; untick the ones to leave out and edit the ones over a card limit. Imported notes become **proposed** cards under the file name (or "Pasted notes"), with no AI involved; **Review them** opens the queue filtered to that import, where **Select** → **Select all shown** → **Publish selected** publishes up to 50 at once (possible duplicates stay for a decision). Up to `INGEST_IMPORT_DAILY_CAP` (500) notes a day per person. From a terminal: `GOBBIT_API_URL=https://<host>/api GOBBIT_TOKEN=<session token> pnpm import:notes notes.csv --deck <slug>` (`--dry-run` only prints what it would import). In a shared or communal deck the token must come from a session that passed the [second step](./docs/design/auth.md#second-step-072-adr-104): set one up, sign in and pass it, then mint the token with `POST /auth/token-exchange` from that session. A token minted earlier does not gain it later.

### Public decks (Phase 8)

A shared or communal deck can publish some of its categories to anyone, without signing in. An owner (or co-owner) sets `isPublic: true` on the deck (`PATCH /decks/{id}`), and an owner or maintainer sets `visibility: "public"` on each category to publish (`PATCH /decks/{id}/categories/{categoryId}`). Strangers then read only published cards in public categories under `/public/{slug}`. Personal decks can't be public, and a private, personal, deleted or unknown deck gets the same 404. Anonymous reads are limited to 600 per hour per IP (in-process, per API instance; 429 with `Retry-After`), and answers carry `Cache-Control: public, max-age=60`.

The same content is also server-rendered HTML for people and search engines, with no JavaScript: `/p/<slug>` (the deck), `/p/<slug>/c/<category>` and `/p/<slug>/i/<cardId>`. Signed-in members who open those links are redirected to the app; `?view=public` shows them the public page instead. A shared link (`/s/<cardId>`) to a public card leads to its `/p/` page. Communal public decks are indexable and listed in `/sitemap.xml` (`/robots.txt` points at it); shared public decks are reachable but `noindex`. Pages are cached for 5 minutes, and any edit, publish, archive, category or deck change shows on the next request. To get a communal deck into Google, add the site in Search Console (domain or URL-prefix property for the public host) and submit `https://<host>/sitemap.xml`.

Strangers can search a public deck at `/p/<slug>/search?q=` (a form on every deck and category page) or `GET /public/<slug>/search`. There is no public Ask. Searches are limited to 120 per hour per IP. Semantic matching for strangers is paid from anonymous budgets (30 query embeddings per hour per IP, 300 per hour in total); past them search is text-only. Search pages are never indexed.

### Deck settings (Phase 8)

Owners and maintainers open **Deck** in the deck header (`/d/<slug>/settings`) to rename the deck and its categories and choose who sees each category (Admins only, Members, Everyone). To make a deck public from the app, set the categories to publish to **Everyone**, then an owner (or co-owner) turns on **Public**: the app lists what will become public, asks to confirm, and shows the `/p/<slug>` address to copy. Owners also invite people with a role (Reader, Editor, Maintainer, Co-owner), change an accepted member's role and remove members or cancel invites. A deck always keeps at least one owner. Everyone else sees the member list. Settings are read-only offline.

### Activity log (Phase 8)

Every change people make to a card (added, proposed, published, edited, archived, restored, deleted, undeleted, discarded, merged) is recorded with who made it, whether it came from the app or a share, and which fields changed (names only, never the old content). Owners and maintainers see it under **Activity** in the deck header (`/d/<slug>/log`), and a single card's history from **History** on the card page. Lines stay after a card is purged or an account is deleted ("Former member"). Background jobs (link checks, snapshots) are not logged, and nothing was recorded before this feature shipped.

### Waitlist (Phase 9)

`POST /waitlist` `{ email, kind, note?, utmSource? }` asks for an invite (kind `family`, `community`, `personal` or `other`). Every well-formed request answers `202 { ok: true }`, whether the address is new, already listed or already a user; only the email differs (a confirm link, a sign-in link, or nothing). The confirm link (`GET /waitlist/confirm?token=`, valid 7 days) redirects to `${APP_URL}/welcome?confirmed=1` or `?confirm=invalid`. Joins are limited per IP and per address (`WAITLIST_JOIN_PER_*_PER_HOUR`); unconfirmed entries are pruned weekly. Counts per week, kind, source and status: `SELECT * FROM waitlist_summary ORDER BY week DESC;`. Reading the decision events and clearing a limit: [`infra/README.md`](./infra/README.md#waitlist) § Waitlist.

The landing page is at `https://<host>/` for anyone without a session (and always at `/welcome`): a short description and the waitlist form, no JavaScript. Signed-in members opening `/` get the app; signed-out app users are sent to the landing page, and `/sign-in` links to it. After deploying it: re-scrape the root URL in WhatsApp/Facebook's sharing debugger so old previews refresh, and in Search Console inspect `https://<host>/` and resubmit `/sitemap.xml` (the root is its first entry).

The privacy notice is at `https://<host>/privacy`, linked from the landing page, sign-in, About and every public page. Its text and contact addresses are in `apps/api/src/public/privacy.ts`; update it whenever Gobbit keeps something new or uses a new company. Handling requests: [`infra/README.md`](./infra/README.md#privacy-and-take-down-requests).

### Your data and deleting your account (060)

**Profile → Your data** downloads everything Gobbit holds about you as one JSON file (`GET /me/export`, at most twice an hour) and opens **Delete my account** (`/settings/delete`). Deleting closes the account at once: you are signed out everywhere and the closing mail carries an undo link that works for 7 days. For each shared or communal deck you own, you choose who inherits it (a co-owner must); with other members but no co-owner it can instead wait for a platform admin to assign an owner (`/admin/decks`), and with no other member it goes offline and is removed. After 7 days the daily `erase-accounts` job deletes the account; your cards in shared decks stay and show "Member". Owners can also hand a deck over from deck settings → Ownership. Run the erasure now with `pnpm job:run erase-accounts`. No env vars. Details and runbook: [`docs/design/privacy.md`](./docs/design/privacy.md).

**Custom deck domains** (062): a platform admin can give a deck its own hostname through Cloudflare for SaaS (`/admin/domains`). It is off unless `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` are set; use one zone and one token per environment. Check domains now with `pnpm job:run domain-check-pending` or `domain-check-active`. Design and runbook: [`docs/design/custom-domains.md`](./docs/design/custom-domains.md), ADR-095.

Platform admins (`PLATFORM_ADMINS`) work the list in the PWA at `/admin/waitlist` (Settings → Platform → Waitlist): `GET /admin/waitlist?status=&kind=&cursor=` (default `confirmed`, oldest first, counts per status), `POST /admin/waitlist/{id}/invite` (creates the account and mails a sign-in link valid `WAITLIST_INVITE_TTL_DAYS`; `201` first invite, `200` resend) and `DELETE /admin/waitlist/{id}` (pending or confirmed only). Everyone else gets `404` on `/admin/*`. See [`docs/design/waitlist.md`](./docs/design/waitlist.md#admin-032-d234d238-adr-064).

### Writing cards (Phase 6)

Members who can edit (owner, maintainer, editor) get **Add card** in a deck (`/d/<slug>/new?type=text|link|table|calc|image`) and **Edit** on cards (`/i/<id>/edit`; "Edit fully" from the review queue). The editor shows a live preview with the same renderer as the list, checks limits as you type (the API stays authoritative) and can create a category inline. Unsaved changes are kept as a local draft in the browser (IndexedDB) and offered on reopen; drafts are deleted on save and on sign-out. Image cards take a photo or pick one (uploaded straight to Cloudinary; needs `CLOUDINARY_URL`), and link cards can **Fetch preview**.

### Browse mode (Phase 6, redesigned in 034)

**Browse** on a deck's All or category list opens `/d/<slug>/browse?c=<category>&i=<card>`: one card per screen, full page.

- **Swipe sideways** for the next or previous card; **scroll down** a card for its details and source; **tap a category** in the top bar's chip rail to switch. After the last card, an end page offers the next category or the way back to the list.
- **Without gestures**: the floating dock has Previous card, the card's actions and Next card; keys are ArrowLeft/ArrowRight and PageUp/PageDown for cards, Escape to close.
- **Offline**: Browse works for categories already cached.
- **Closing** returns to the list at the current card.

Paging is native CSS scroll-snap; there is no gesture library.

### Interactive API

- **OpenAPI Schema:** `GET /openapi.json` (OpenAPI 3.1.0)
- **REST examples:** See `apps/api/api.http` for cURL examples

### Authentication

Members sign in by a mailed magic link, with Google (when configured) or with a password (set through a mailed link); sessions are server-side. Browsers get an HttpOnly session cookie (unsafe methods require an allowed `Origin`, CSRF); scripts and native clients use `Authorization: Bearer <token>`.

```bash
# 1. request a link (with MAIL_PROVIDER=console it is printed to the API log)
curl -X POST http://localhost:3000/auth/magic-link \
     -H 'Content-Type: application/json' -d '{"email":"you@example.test"}'

# 2. open the logged link in a browser (sets the cookie), or use a seeded bearer:
curl -H "Authorization: Bearer $SMOKE_SESSION_TOKEN" http://localhost:3000/me
```

Every account has one personal deck, created on sign-in and addressed as `me` (`decks/me` in the API, `/d/me` in the PWA); it can't be deleted or shared. Only platform admins (`PLATFORM_ADMINS`) can create communal decks. Access is per deck: the account owner is implicitly `owner` of its decks; invited members get `reader` (default), `editor`, `maintainer` or `owner` (co-admins, e.g. the Phase 8 communal deck; everything the account owner can do except delete the deck). Re-inviting a pending member replaces the invite: the new role applies and older links stop working. Decks a user cannot see return 404; forbidden actions return 403 `/problems/forbidden`. Categories marked `private` (and cards filed only under them) are hidden from readers and editors. See `docs/design/auth.md` for details.

### First run (empty instance)

1. Locally: `pnpm db:seed` creates only your owner user. Deployed: skip it — the first sign-in creates you.
2. `POST /auth/magic-link {"email":"<SEED_OWNER_EMAIL>"}` and open the link (console mailer: API log). You land on `/me` with `decks: []`.
3. `POST /decks {"name":"Family","slug":"family","kind":"shared"}` — the `general` category is created for you.
4. `POST /decks/family/invites {"email":"<second person>","role":"reader"}` — they open their link and see only Family.

Everything else (categories, cards) is created through the API; there is no sample data (D49).

### Bearer for `api.http`: mint and rotate

- **Local:** `openssl rand -base64 32` → `SMOKE_SESSION_TOKEN` in `.env` → `pnpm db:seed` (re-running with a new value rotates it; the seeded session lasts 365 days).
- **Deployed:** there is no seed. Sign in as the owner in a browser, copy the `gobbit_session` cookie, then mint a bearer and use it as `SMOKE_SESSION_TOKEN` in your `.env`:

  ```bash
  curl -s -X POST https://gobbit.niranhome.win/api/auth/token-exchange \
       -H 'Cookie: gobbit_session=<value>' | jq -r .token
  ```

  It is a 90-day sliding session; after 90 idle days mint a new one.

Either kind dies with `POST /auth/logout-all` (and with `POST /auth/logout` sent with that token, e.g. from `api.http`) — mint or seed again.

## Project Structure

```
service/
├── apps/
│   ├── api/          # Hono HTTP server, services, routes, worker (embeddings, ingestion)
│   └── web/          # Reader PWA (React + Vite) and its Caddy image
├── packages/
│   ├── api-client/   # Generated OpenAPI types + typed fetch/query client
│   ├── shared/       # Zod schemas, types, utilities
│   └── db/           # Drizzle ORM, migrations, seeding
├── e2e/              # Playwright e2e (own Compose stack per run)
├── infra/            # Docker Compose (deployed + local overlay), DB init, backups (README)
├── docs/             # Architecture & design decisions
├── specs/            # spec-kit feature specs, plans and tasks (Phase 6 on)
├── .specify/         # spec-kit constitution, templates and scripts
├── .env.example      # Environment variable template
└── README.md         # This file
```

## Documentation

- **[Architecture](./docs/architecture.md)** – Compact system map; per-area detail in [`docs/design/`](./docs/design/), decisions in [`docs/adr.md`](./docs/adr.md)
- **[Roadmap](./PLAN.md)** – Phase demos and progress
- **[Specs](./specs/README.md)** – Feature specs, plans and tasks (spec-kit) · **[Constitution](./.specify/memory/constitution.md)** – principles every plan is checked against
- **[iPhone Shortcut and email-in](./docs/shortcut/README.md)** – Building/publishing the Shortcut, inbound mail setup
- **[Contributing](./CONTRIBUTING.md)** · **[Security](./SECURITY.md)** · **[Code of Conduct](./CODE_OF_CONDUCT.md)**

## Development

### Workspace Structure

This is a **pnpm monorepo** with workspace `packages/` and `apps/`. Each package:

- TypeScript strict mode, no build step (runtime via `tsx`)
- ESM everywhere (`"type": "module"`)
- Named exports only
- Relative imports without extensions

### Git hooks

`pnpm install` points git at `.githooks/` (the `prepare` script). No extra dependencies:

- **pre-commit:** Prettier and ESLint on the staged files only, check mode (nothing is rewritten). Fix with `pnpm format` / `pnpm lint --fix` and stage again.
- **pre-push:** `pnpm typecheck && pnpm test:unit` (~10 s). Integration and smoke tests stay in CI.

Skip once with `--no-verify`.

### Planning (spec-kit)

From Phase 6 on, features are specified, planned and implemented with [spec-kit](https://github.com/github/spec-kit) 1.5.1 and Claude Code. Nothing to install beyond [uv](https://docs.astral.sh/uv/) (only needed to run the `specify` CLI); the agent skills are committed in `.claude/skills/speckit-*`.

1. In Claude Code, run `/speckit-specify <the outcome you want>`: this creates `specs/NNN-name/spec.md` (numbered from `006`).
2. `/speckit-clarify`, then `/speckit-plan`, `/speckit-tasks` and `/speckit-analyze`.
3. `/speckit-implement`, then `/speckit-converge`; repeat both until converge reports Converged.

Plans gate on [`.specify/memory/constitution.md`](./.specify/memory/constitution.md); project-specific templates live in `.specify/templates/overrides/`. Conventions (numbering, decision IDs, how specs age) are in [`specs/README.md`](./specs/README.md). To upgrade spec-kit, change the version in the command below, run it on a branch and review the diff:

```bash
uvx --from specify-cli==1.5.1 specify init --here --force --non-interactive --integration claude --script sh
```

### Database

- **Schema:** PostgreSQL 17 with pgvector + pg_trgm extensions
- **ORM:** Drizzle with snake_case columns, TypeScript camelCase
- **Migrations:** SQL files generated by drizzle-kit, custom up/down scripts
- **Constraints:** DB-enforced card limits (body length, payload size, type validation)
- **Triggers:** Auto `updated_at`, default category creation, default category protection

### Testing

| Layer | Tool | Scope | Environment |
|-------|------|-------|-------------|
| Unit | Vitest | `*.test.ts` next to code | Node |
| Integration | Vitest + Testcontainers | `*.int.test.ts` in `test/` | Docker (PostgreSQL) |
| Search eval | Vitest + Testcontainers | `*.search.test.ts` in `apps/api/test` | Docker (PostgreSQL) |
| E2E / Smoke | Playwright `@smoke` | `e2e/tests/smoke/` — critical journeys | Throwaway Compose stack built from the PR (CI `e2e` job); after a deploy, `pnpm post-deploy-check` |
| E2E / Full | Playwright `@full` | `e2e/tests/full/` — everything else | Throwaway Compose stack, nightly on `main` and when a PR carries the `e2e:full` label (`e2e-full.yml`) |

Run with `pnpm test`, `pnpm test:unit`, `pnpm test:int`, `pnpm test:search`, or `pnpm test:e2e`.

**Which e2e tier?** Every feature or fix picks one and states it in its plan and PR (constitution V, ADR-053):

- **smoke**: it is on a critical journey (sign-in, reading a deck, creating or editing a card, photo upload, search, share/ingest submit, review publish), a regression would block core use, or it crosses a deployment boundary (proxy, CSP, env or secret, a third-party call);
- **full**: secondary paths, role variants, extra negatives, async or costly third-party work, cross-browser or offline variants;
- **none**: pure logic with no new UI or flow (unit/integration only).

A bug that reached production gets its regression test at the tier that would have caught it. Plans: [`specs/010-e2e-journeys`](./specs/010-e2e-journeys/plan.md) (smoke as real-usage journeys on every PR) and [`specs/011-e2e-nightly`](./specs/011-e2e-nightly/plan.md) (what the nightly run still lacks).

### Formatting & Linting

- **Prettier:** `singleQuote: true, printWidth: 100, trailingComma: 'all'`
- **ESLint:** `@eslint/js + typescript-eslint`

Run `pnpm lint && pnpm format` before committing.

### API Development

Request/response flow:

1. **Routes** (`src/routes/*.ts`) – Parse & validate input via `@hono/zod-openapi`, extract current user
2. **Services** (`src/services/*.ts`) – Business logic, authorization checks, Drizzle queries
3. **Repositories** (`src/repositories/*.ts`) – Direct database access via Drizzle ORM
4. **Mappers** (`src/lib/mappers.ts`) – Convert database rows to API DTOs

Error handling via custom `HttpError` class and Postgres constraint mapping.

## License

Licensed under the [Mozilla Public License 2.0](./LICENSE). Third-party notices for the packages bundled into the web app are generated at build time and served at `/licenses.txt` (linked from ⋯ → About). You may use, modify and distribute this code, including in commercial and closed-source products; modifications to MPL-licensed files must be shared under the same license, and existing notices must be kept.

---

Questions, bugs and ideas: open a GitHub issue. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before sending a pull request.
