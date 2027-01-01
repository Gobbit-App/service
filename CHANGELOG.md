# Changelog

Changes that matter when deploying or running Gobbit: new or changed environment variables,
services and manual steps. Feature detail lives in `specs/` and `docs/`; the full list of
variables is in `README.md` → *Environment Variables (Production)*.

Every change that adds, renames, removes or makes an environment variable required gets an entry
here in the same PR. Mark entries that stop a deploy from starting without action as
**Action required**.

## Unreleased

### 2027-01-01 — Request limits per person

- New optional variables, all with defaults: `ITEM_CREATE_PER_USER_PER_MINUTE` (2), `ITEM_CREATE_PER_USER_PER_HOUR` (50), `ITEM_CREATE_PER_ADMIN_PER_MINUTE` (30), `ITEM_CREATE_PER_ADMIN_PER_HOUR` (500) and `WRITE_PER_USER_PER_MINUTE` (30). The admin limits are for `PLATFORM_ADMINS`, and for owners and maintainers of a communal deck. Not a deploy blocker; raise them in the server env if real members get "Too many requests".
- A card that fails validation counts toward `WRITE_PER_USER_PER_MINUTE`, not toward the create limits.
- Signed-in reads are limited to 600 a minute per person. This is a constant, not a variable.
- Only `PLATFORM_ADMINS` can create communal decks (`POST /decks` answers 403 to others). Existing communal decks are unchanged.

### 2027-01-01 — Second step: server key (072)

- **Action required**: set `SECOND_STEP_KEY` (secret, API + worker) on staging (Dokploy) and production (`/opt/gobbit/.env`) before deploying: ≥ 32 characters (`openssl rand -hex 32`), a different one per environment. Production-mode `api` and `worker` do not start without it. It seals authenticator app keys in the database; keep it, changing it means everyone sets their app up again.

### 2027-01-01 — Second step: window for sensitive changes (072)

- New optional `SENSITIVE_SECOND_CHECK_WINDOW` (default `4`): whole hours, 1 to 24, after a second step during which a sensitive change is made without asking again; any other value stops the start. Not a deploy blocker.

### 2026-12-31 — Reload production

- New manual workflow **Reload production** applies a changed `/opt/gobbit/.env` without a deploy. To use it, reinstall the deploy script on the production server (`infra/README.md` → *Production*); until then the workflow fails with the script's usage message and changes nothing.

### 2026-12-29 — Production deploy removes unused images sooner

- A production deploy now removes unused Docker images built more than 48 hours ago (was 7 days). To apply it, reinstall the deploy script on the production server (`infra/README.md` → *Production*); until then the old limit stays.

### 2026-12-28 — Monitoring push with the production deploy (071)

- New optional secrets `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN` in the GitHub `Production` environment (not app variables): with both set, **Deploy production** applies the dashboard and alert rules of the deployed commit; with neither, it skips; with only one, the push job fails. Not a deploy blocker. Setup: [`infra/README.md` § Production monitoring](infra/README.md#production-monitoring-068-adr-101).

### 2026-12-26 — Production monitoring (068, ADR-101)

- New optional `GRAFANA_METRICS_URL`, `GRAFANA_METRICS_USER`, `GRAFANA_LOGS_URL`, `GRAFANA_LOGS_USER` and `GRAFANA_CLOUD_TOKEN` (secret; also the on switch), all empty by default, production server only (`/opt/gobbit/.env`). Staging is unchanged.
- **Action required** before the next production deploy, with or without these settings: `api` and `worker` now log to the system journal and do not start without it; the server also needs Docker Compose 2.24.4 or newer. Run the checks in [`infra/README.md` § Production monitoring](infra/README.md#production-monitoring-068-adr-101).
- Reinstall the deploy script on the production server before turning monitoring on; setup steps are in the same section.

### 2026-12-25 — Cloudinary root folder per environment

- New optional `CLOUDINARY_ROOT_FOLDER` (default `gobbit`; the production overlay sets `gobbit/prod`): the parent folder of every new upload, for environments that share one Cloudinary account. Not a deploy blocker. **Staging**: set it to `gobbit/staging` in Dokploy. Do not move existing files in Cloudinary: their ids are stored in the database and would stop resolving.
- `pnpm media:reconcile` now only lists and deletes files under its own root folder. Generated share images move from `og/` to `<root>/og/` as they are re-rendered.

### 2026-12-24 — Production environment (ADR-099)

- New manual workflow **Deploy production** and overlay `infra/docker-compose.production.yml`. Staging (Dokploy) is unchanged; no action required there.
- Production server only (`/opt/gobbit/.env`): new required `POSTGRES_PASSWORD` (hex, it goes into a URL) and `CLOUDFLARE_TUNNEL_TOKEN` (needed once `COMPOSE_PROFILES=tunnel` is set).
- GitHub `Production` environment: new secrets `DEPLOY_HOST`, `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS`; its `API_BASE_URL` variable turns on the post-deploy check.

### 2026-12-12 — Custom deck domains (062)

- New optional `CLOUDFLARE_API_TOKEN` (secret) and `CLOUDFLARE_ZONE_ID` (custom deck domains are off unless both are set; one zone and one token per environment, never shared or copied; token scope "SSL and Certificates: Edit" on that zone only). New optional `CLOUDFLARE_API_URL` (default `https://api.cloudflare.com/client/v4`; only changed for the e2e stand-in). Not a deploy blocker; no action required.

### 2026-12-06 — App metrics and usage poll (059)

- New optional `METRICS_PORT` (Compose sets `9464` for `api` and `worker`, `expose` only, never published; unset means no listener), `RESEND_DAILY_LIMIT` (default `100`), `RESEND_MONTHLY_LIMIT` (`3000`), `CLOUDINARY_CREDITS_LIMIT` (`25`), `MODEL_DAILY_BUDGET_USD` (unset) and `OPENROUTER_MANAGEMENT_KEY` (unset; the balance call is skipped without it). New migration `0039_mail_sends` adds the `mail_sends` table. Not a deploy blocker; no action required. The K2 scraper (Alloy) needs `METRICS_PORT` to read the metrics. The mail count starts empty at deploy, so it under-reports for the first day.

### 2026-12-05 — Google sign-in (058)

- New optional `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (set both or neither; the API refuses to start with only one). Google sign-in is off unless both are set. New optional `GOOGLE_ISSUER_URL` (default `https://accounts.google.com`; only changed for the e2e stand-in). Not a deploy blocker. **Action required** only to turn Google on: create the OAuth client (consent screen External and published, scopes `openid email`, redirect URI `${API_URL}/auth/google/callback`) and set the two secrets.

### 2026-12-02 — One registration flow (055)

- New optional `MEMBER_INVITE_TTL_DAYS` (default `30`): how long a deck member invite stays valid. Not a deploy blocker; no action required. Pending invites already sent now show "expires in 30 days".

### 2026-11-24 — Invite by link (052, D475)

- New optional `INVITE_LINKS_WAITING_MAX` (default `10`): most waiting invite links per deck. Not a deploy blocker; no action required.

### 2026-11-23 — Member email privacy (051, D461)

- New migration `0029_invited_by_email` adds `memberships.invited_by_email`. Invites that are pending when it runs default to false, so their inviter no longer sees the typed address until the invite is re-sent. No environment variable changes, no action required.

### 2026-11-21 — Import v2: images and media from the command line (049, D450)

- `pnpm import:notes` now uploads `cover` / `image` files (paths relative to the notes file) and `type: media` rows. `POST /decks/{id}/imports` drafts accept `type: media` with `payload` and `cover` (additive); they are refused with `/problems/import-unknown-file` unless the asset is recorded for the deck. The web import marks such rows "Import this file from the command line". No environment variable changes, no migration, no action required.

### 2026-11-20 — Smart share is per person (050)

- **Action required**: new migration `0028_smart_share`. After it runs, smart share (model-written cards from a share) is off for every user except platform admins, who stay on. Right after the migration, switch your curators on with the SQL in the runbook, [`docs/design/ingestion.md`](docs/design/ingestion.md#smart-share-and-best-effort); until then their shares get best-effort cards. No environment variable changes.

### 2026-11-20 — Import v2: card per section, fields, several categories, strict mode (049, D443–D451)

- **Behaviour change:** in a Markdown import, a `##` heading outside a code fence now starts a card (`#` still groups cards under a category); files without a `##` import as before. Lines directly under a `##` can set `source:`, `categories:` (several, comma-separated) and `type:`; `cover`, `image` and `type: media` are refused as row errors in the web import (the command line handles them, see the 2026-11-21 entry).
- `pnpm import:notes` is now strict by default: a card naming a category the deck does not have is refused and reported; pass `--no-strict` for the old behaviour. `POST /decks/{id}/imports` takes an optional `strict` and a draft's `unmatched` names (additive; old clients unchanged).
- New optional `INGEST_IMPORT_DAILY_CAP` (default `500`): bulk-import rows per user per rolling day, previously a fixed constant. Rows over it are reported refused (`/problems/rate-limited`, with when a slot frees up) and the 429 `Retry-After` is now the real time until the oldest counted job ages out, not a fixed hour. Not a deploy blocker.
- Category names with no Latin letters (e.g. Hebrew) now get a derived address `c-` + 8 hex characters instead of a 400; a clash asks for an explicit `slug`. No environment variable changes, no migration, no action required.

### 2026-11-19 — Bulk publish continues past a card that cannot be published

- `POST /decks/{id}/review/publish` no longer aborts on the first unexpected error: that card is reported in `skipped` with the new reason `publish-failed` and the rest are published. No environment variable changes.

### 2026-11-18 — Self-contained e2e: SMTP mail and per-IP limits (047, D433–D435)

- `MAIL_PROVIDER` accepts a third value, `smtp`, which also needs `SMTP_URL` and `MAIL_FROM`. Production keeps `resend`; nothing changes unless you set it.
- New optional environment variables (no action needed): `SMTP_URL` (default empty, only read when `MAIL_PROVIDER=smtp`), `MAGIC_LINK_PER_IP_PER_HOUR` (default `20`) and `CALLBACK_PER_IP_PER_HOUR` (default `30`), the per-IP sign-in link and callback limits that were fixed before.

### 2026-11-16 — Member profile and creator avatar (046, D417–D429)

- Members can set a username, first and last name, location and a cropped profile photo (new migration `0027_member_profile`, additive). Cards in shared and communal decks show who added them as an avatar, and a deck owner can invite a member by username. A member with a username no longer shows an email address in the members list.
- New optional environment variables (no action needed): `USERNAME_HOLD_DAYS` (default `30`, days a
  released username stays reserved for its previous owner) and `PROFILE_LOOKUP_RATE_PER_HOUR`
  (default `30`, profile lookups and username invites per member per hour) and
  `PROFILE_UPDATE_RATE_PER_HOUR` (default `30`, profile saves per member per hour).

### 2026-11-16 — Card cover image (044, D406–D415)

- Text, reminder, event, table and calc cards can carry an optional cover image, shown as a bar below
  the title. It lives in a new `items.cover` column (migration `0026_card_cover`, additive) and is
  counted by the media sweep.
- No new environment variables; nothing to set.

### 2026-11-15 — Yearly event repeats (D402–D405)

- Event cards can be marked "Repeats every year" in the editor, and shares whose page says so
  (schema.org `eventSchedule` P1Y, or the model reads "every year") propose one. The card always
  shows its current or next occurrence; the new worker sweep `event-roll-sweep` (every 15 minutes)
  rolls ended yearly cards forward and their notifications with them.
- No new environment variables and no migration; nothing to set.

### 2026-11-13 — Media cards, shared files (045 PR 4, D393, D395, D396)

- Shares (share sheet, Shortcut, email-in) may now carry a PDF, audio or video file; it becomes a
  proposed media card without a model call. Several shared photos become one gallery.
- New optional variables (API and worker, in the Compose `x-api-env` block), with defaults:
  `INGEST_MAX_BYTES_PDF` (10 MB), `INGEST_MAX_BYTES_AUDIO` (15 MB), `INGEST_MAX_BYTES_VIDEO`
  (24 MB). Each must stay within the 25 MB share body limit. Nothing to set to keep deploying.

### 2026-11-13 — Media cards, foundation (045 PR 1, D386–D390, D393, D398)

- Migration `0025_media_cards` renames the `item_type` value `image` to `media`, reshapes every
  photo card's payload into a one-photo gallery (`{ kind: 'image', images: [...] }`) without
  moving `updated_at`, adds the `media_kind` and `asset_resource_type` enums and new `assets`
  columns (kind, resource type, duration, pages, etag, original file name, verified/rejected).
  Its down migration refuses while a PDF, audio or video card, a multi-photo gallery or a
  video/PDF file exists.
- The API still accepts `type: 'image'` and the flat photo payload for one release (D387) and logs
  `item.type_alias`; retire the alias once that event is silent for 30 days.
- New optional variables (API and worker, in the Compose `x-api-env` block), all with defaults:
  `MEDIA_MAX_BYTES_PDF` (10 MB), `MEDIA_MAX_BYTES_AUDIO` (15 MB), `MEDIA_MAX_BYTES_VIDEO` (25 MB;
  at most 100 MB) and `MEDIA_VERIFY_BATCH` (200 files the daily `media-sweep` checks against
  Cloudinary). Nothing to set to keep deploying.
- **Action required before 045 PR 2 deploys**: enable *Settings → Security → Allow delivery of
  PDF and ZIP files* on the Cloudinary cloud, or a PDF card's "Open original" answers 401.

### 2026-11-11 — Ask switched off behind `ASK_ENABLED` (D385)

- New `ASK_ENABLED` (API, default `false`, in the Compose `x-api-env` block). Ask isn't ready for
  users: with it unset, `/config` reports `search.ask: false` (the PWA hides the Ask toggle) and
  `POST /decks/{id}/ask` answers 503 even when `OPENROUTER_API_KEY`/`ANTHROPIC_API_KEY` is set.
  Set it to `true` to turn Ask back on. Ingestion and semantic search are unaffected. Nothing to
  set to keep deploying.

### 2026-11-10 — Card body limit raised to 2000 characters (D384)

- Migration `0024_card_body_2000` replaces the `items_body_len_chk` CHECK (600 → 2000 code
  points). Its down migration restores 600 as `NOT VALID`: longer bodies stay, new writes are
  checked. No new variables; nothing to set.

### 2026-11-09 — Event cards: shares become events (042, D370, D374–D378, ADR-076)

- Migration `0023_events_ingest` widens the `ingest_jobs.auto_publish` CHECK with
  `held_event_unverified`. Its down migration fails while a row holds that value.
- `POST /ingest` accepts an optional IANA `timeZone`. The share target and paste box send it;
  the iPhone Shortcut sends it once it gains the Format Date `VV` step
  (`docs/shortcut/README.md`). Without it, `INGEST_DEFAULT_TIME_ZONE` (from the backend entry below,
  default `UTC`) applies. No new variables; nothing to set.
- The `EVENT_*` and `INGEST_DEFAULT_TIME_ZONE` variables are now in the Compose `x-api-env`
  block, so the deployed stack passes them through when set.

### 2026-11-09 — Event cards: backend (042, D355–D376)

- Migration `0022_events` adds the `event` card type, `event_cards`, `event_notices`,
  `event_mutes` and a `kind` on `notification_deliveries`. Its down migration refuses while any
  event card exists.
- New optional limits, all with defaults (unset → nothing to set). The four caps may only lower
  the shared limit: `EVENT_NOTIFY_TIMES_MAX` (3), `EVENT_NOTIFY_BEFORE_MAX_DAYS` (365),
  `EVENT_START_MAX_DAYS` (1826), `EVENT_LOCATION_MAX` (200). Also `EVENT_ALLDAY_NOTICE_HOUR`
  (9, 0–23), `EVENT_NOTICE_GRACE_MINUTES` (5) and `INGEST_DEFAULT_TIME_ZONE` (`UTC`, an IANA
  zone). An out-of-range value or an unknown zone stops the API and the worker from starting.

### 2026-11-06 — Share visuals: GobbitBot, richer preview images (041, D343–D353, ADR-075)

- Preview fetches now identify as `GobbitBot/1.0` ([`docs/crawler.md`](docs/crawler.md)); link
  checks keep the browser-like identity.
- New optional `LINK_IMAGE_TRIES` (default 3), `LINK_ARTICLE_IMAGE_MIN_PX` (300) and
  `LINK_LOOKUP_TIMEOUT_MS` (2500). Unset → defaults; nothing to set.
- **After deploying (once)**: `pnpm links:image-backfill` (try `--dry-run` first) enqueues the
  snapshot job for existing link cards with text but no picture. Needs `DATABASE_URL`, plus
  `CLOUDINARY_URL` unless `--dry-run`, and a running worker. Runbook:
  `docs/design/links.md` → *Runbook: image backfill*.

### 2026-11-06 — Dead man's switches for the API and the worker (D342, ADR-074)

- **Action required (to get alerts)**: new optional `HEALTHCHECK_API_URL` and
  `HEALTHCHECK_WORKER_URL` (secrets, `https://` only; an `http://` value stops the process from
  starting). Create the two Healthchecks.io checks and set the ping URLs in the Dokploy
  environment (`infra/README.md` → *Monitoring*). Unset → no pings, no alerts.

### 2026-11-06 — The repo drives the deployed Compose (D341, ADR-073)

- **Action required (once, before merging)**: switch the Dokploy Compose service from *Raw* to
  *Git*: repository `https://github.com/Gobbit-App/service.git`, branch `main`, Compose path
  `./infra/docker-compose.yml`, Autodeploy on. From then on every deploy runs the committed file;
  never edit the Compose in Dokploy.
- Removed from the Compose: the `umami` service and its `UMAMI_DATABASE_URL`, `UMAMI_APP_SECRET`
  and `STATS_HOST` variables. Production already uses the shared Umami in its own Dokploy project;
  `ANALYTICS_UPSTREAM` now defaults to its container (`services-umami-4viuzs-umami-1:3000`).
  Locally, `--profile analytics` still runs a `umami` service from `docker-compose.local.yml`.
- `api`, `worker` and `web` logs rotate (json-file, 50 MB × 10).

### 2026-11-03 — Reminder notifications (037)

- **Action required (only to turn on web push)**: new optional `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY` (secret) and `VAPID_SUBJECT` (`mailto:` or `https://`). Set all three or none
  (a partial set stops the API from starting); generate the pair with
  `pnpm dlx web-push generate-vapid-keys`. Unset → no push: Settings shows only the email switch
  and the push routes answer 404. Reminder emails go out through the existing `MAIL_PROVIDER`.
- New optional tuning variables `NOTIFY_MAX_ATTEMPTS` (default `5`), `NOTIFY_RETRY_BASE_SECONDS`
  (`60`) and `REMINDER_SWEEP_BATCH` (`200`). The worker runs a `reminder-sweep` every minute; it
  uses the notification tables from migration `0021_reminders`, so nothing to migrate.

### 2026-11-03 — Reminder cards (037)

- New optional variables `REMINDER_MAX_DEADLINE_DAYS` (default `1825`),
  `REMINDER_MAX_SHOW_BEFORE_DAYS` (`365`) and `REMINDER_RESOLUTION_MAX` (`600`). They can only
  lower these defaults; a higher value stops the API from starting. Migration `0021_reminders`
  (runs on API start) adds `items.reveal_at`, the `reminders` table with its triggers and the
  notification tables used later by 037. Nothing to do on deploy.

### 2026-11-03 — Analytics consent is opt-in (035 amendment, D281)

- **Action required (privacy)**: no new variables. Analytics now sends nothing until the person
  allows it. Members who never answered stop being counted and see a modal "Help improve
  Gobbit?" question (Allow / No thanks) on their next visit; visitors see the same kind of
  question on the landing, public and share pages. A visitor's device Allow never counts for a
  member. `analytics.config` now logs `consent: "opt_in"` (update any alert that expects
  `opt_out`, see `infra/README.md` § Landing analytics). Expect lower counts until people answer.

### 2026-11-03 — Analytics consent (035)

- **Action required (privacy)**: no new variables. Do Not Track is no longer honoured; analytics
  is on unless declined. Members see a one-time "Help improve Gobbit?" prompt (changeable in
  Settings → Privacy); visitors to the landing, public and share pages see a small banner. API
  pages now load `/analytics/page.js`, which injects the tracker only when the browser hasn't
  declined. Migration `0020_analytics_consent` adds three nullable `users` columns and the
  `analytics_consent_events` audit table (runs on API start). `analytics.config` logs
  `consent: "opt_out"`; counts by choice: `infra/README.md` § Landing analytics.

### 2026-11-01 — App analytics (033)

- **Action required (privacy)**: no new variables, but with `ANALYTICS_SITE_ID` set this deploy
  also measures the app (members identified by their Gobbit user id), public pages and share
  previews: route patterns, screen names and four content events only. The landing page and
  Settings now carry a privacy note; make sure invitees see it before the next invite batch.
  There is no per-surface switch: unset `ANALYTICS_SITE_ID` to turn analytics off everywhere.

### 2026-10-29 — Landing analytics (031, #66)

- **Action required (before deploying the new compose)**: `UMAMI_DATABASE_URL`,
  `UMAMI_APP_SECRET` (Dokploy secrets): the new `umami` service's own database on the shared
  Postgres and a random secret (`openssl rand -hex 32`). Without them only `umami` fails; setup
  in `infra/README.md` § Landing analytics. Re-paste `infra/docker-compose.yml` into Dokploy
  (Compose → *Raw*).
- `ANALYTICS_SITE_ID` (optional, API): Umami website id. Must be a UUID or the API refuses to
  start; unset → no tracker.
- `STATS_HOST` (optional, compose): Umami dashboard hostname (default
  `gobbit-stats.niranhome.win`).
- `ANALYTICS_UPSTREAM` (optional, web): Caddy upstream for `/stats/*` (default
  `gobbit-umami:3000`).

### 2026-10-29 — Registration gate (029, #63)

- `REGISTRATION_MODE` (optional, API + worker): `waitlist` (default, closed sign-up) or `open`.
  Any other value stops the API from starting.

### 2026-10-29 — Waitlist (028, #62)

- **Action required**: `LOG_HASH_KEY` (Dokploy secret, API + worker): ≥ 32 characters
  (`openssl rand -hex 32`), keys `emailHash`/`ipHash` in decision events. **Required in
  production**: the API refuses to start without it. Keep it stable; rotating it only breaks
  matching against older logs.
- `WAITLIST_JOIN_PER_IP_PER_HOUR` (optional, default 10), `WAITLIST_JOIN_PER_EMAIL_PER_HOUR`
  (optional, default 3): waitlist join limits.
