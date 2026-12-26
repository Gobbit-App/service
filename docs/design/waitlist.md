# Waitlist (Phase 9, `specs/028-waitlist`, ADR-061)

People ask for an invite with an email address and a kind (`family`, `community`, `personal`,
`other`). Entries are double opt-in, never reveal whether an address is known, and are pruned when
nobody confirms them. The landing page (030), the sign-in gate (029) and the admin screen (032)
build on this.

## Table and statuses (D217)

- `waitlist_entries`: one row per request. Email stored normalized (lower-case CHECK), `kind`,
  `source` (`landing | sign_in`), `status` (`pending | confirmed | invited | removed`), optional
  `note` (≤ 500 code points) and `utm_source` (≤ 64, `[a-z0-9_-]`), confirm token hash + expiry,
  `confirmed_at`, `invited_at`, `invited_by`, `user_id`, `removed_at`.
- One live entry per email (partial unique index `WHERE status <> 'removed'`); a removed address
  can join again.
- CHECKs tie timestamps to status (`pending` ⇒ token hash and expiry; `confirmed`/`invited` ⇒
  `confirmed_at`; `invited` ⇒ `invited_at`; `removed` ⇒ `removed_at`). Transitions live in
  `waitlist.service` only.

## Join (D218, D219)

`waitlist.service.join()` holds every rule; `POST /waitlist` (JSON, `source = 'landing'`), 030's
HTML form and 029's gate (`source = 'sign_in'`, `skipRateLimits`) call it. Every well-formed
request answers `202 { ok: true }`; only the mail differs:

| Case | Row | Mail | `waitlist.join` outcome |
| --- | --- | --- | --- |
| Honeypot `website` filled | none | none | `dropped` · `honeypot` |
| Per-email limit reached | none | none (429) | `refused` · `per_email` |
| Email belongs to a user | none | existing-user (sign-in link) | `existing_user` |
| No live entry | insert `pending`, new token | confirm | `created` |
| `pending` | new token (old one dies); form fields updated for `landing` only | confirm | `resent` |
| `confirmed` / `invited` | unchanged | none | `unchanged` · `already_confirmed` / `already_invited` |

- The per-email check (3 per hour, `rate_limit_counters` key `waitlist:email:<sha256>`) runs before
  any lookup, so a known and an unknown address are refused alike.
- The per-IP limit (10 per hour) is its own in-memory bucket on `/waitlist/*` (join and confirm
  share it); its refusal records `rate_limit.refused` with `bucket: 'waitlist'`.
- Both limits are env vars (`WAITLIST_JOIN_PER_IP_PER_HOUR`, `WAITLIST_JOIN_PER_EMAIL_PER_HOUR`);
  an invalid value fails start-up.
- Mail goes out after the commit. A send failure records `waitlist.mail` `failed` (error level,
  no address) and still answers 202.

## Confirm (D218)

`GET /waitlist/confirm?token=` (outside OpenAPI, `Cache-Control: no-store`,
`Referrer-Policy: no-referrer`) runs one atomic `UPDATE … WHERE token_hash = $1 AND status =
'pending' AND expires > now()`. It answers `303` to `${APP_URL}/welcome?confirmed=1` or
`?confirm=invalid`; without `APP_URL`, `200 { confirmed }`. Tokens are 32 random bytes, stored as
sha256, valid 7 days. After a miss, a second lookup by hash tells `unknown`, `used` and `expired`
apart for the `waitlist.confirm` event only.

## Records (D239, D240)

- Decision events: `waitlist.join`, `waitlist.confirm`, `waitlist.mail` (`template` = `confirm |
  existing_user`), `waitlist.prune`, `rate_limit.refused`. Fields are ids and keyed hashes
  (`emailHash`, `ipHash` from `lib/log-hash.ts`, HMAC with `LOG_HASH_KEY`), never an address or
  IP. Levels and alert thresholds: `specs/028-waitlist/plan.md` § Accountability; reading them:
  `infra/README.md` § Waitlist.
- Audit rows: `waitlist_events` (`entry_id` without FK so it outlives the prune, `action`,
  `actor_id`, `source`, `created_at`), written in the same transaction as the change (`created`,
  `resent`, `confirmed`; 032 adds `invited`, `invite_resent`, `removed` with the admin as actor).

## Prune (D220)

Weekly `prune-waitlist` (Sunday 06:00) deletes `pending` entries whose link expired more than 30
days ago and `removed` entries removed more than 30 days ago; their `waitlist_events` rows stay.
It records `waitlist.prune` with both counts.

## Summary view (D221)

`waitlist_summary` (hand-written SQL in migration 0018) counts entries per ISO week, kind, source
and status; an `invited` entry with `registered_at` set counts as `joined` (migration 0045; it used to
look for a session, and ended sessions are now pruned). No emails, tokens or notes. Read it with
`SELECT * FROM waitlist_summary ORDER BY week DESC;`.

## Landing page (030, D226–D230, D242, ADR-063)

- **Addresses**: the API renders `GET /welcome` and `GET /welcome/joined` (`routes/landing.ts`,
  plain `app.get`, outside OpenAPI) with 017's `layout()` and `public/landing.ts`. Canonical and
  `og:url` are always `${APP_URL}/` (`landingUrl()` in `public-url.ts`); the root is the first
  sitemap entry. All copy is in `public/landing-copy.ts` (`LANDING_COPY_EN`), so a translation is
  a second object of the same shape.
- **Caddy cookie rule**: `@landing` (path `/`, no `gobbit_session` cookie) rewrites `/` to
  `/welcome?{query}` and sets `X-Gobbit-Via: root`; `@welcome` proxies `/welcome[/joined]` (and `/privacy`) and
  strips any client-sent `X-Gobbit-Via`. With the cookie, `/` stays the SPA. Vite's dev proxy
  sends `/welcome[/joined]` to the API but does not emulate the `/` rule.
- **Signed-out app home (D227)**: a 401 on `/` (only `utm_*` in the query) sends the SPA to
  `/welcome?from=app` with a full page load (`window.location.replace`); deep links still go to
  `/sign-in?next=…`. The service worker's navigation denylist skips `/welcome[/joined]`, and links
  into it from the app are document links (`ButtonLink document`, plain `<a>`).
- **States**: `default`, `joined` (its own path, `noindex`), `confirmed` (`?confirmed=1`),
  `confirm-invalid` (`?confirm=invalid`, form shown again), `invalid` (400/429 re-render,
  `noindex`) and `signed-in` ("Open Gobbit", no form). Anonymous answers are
  `public, max-age=300`; signed-in and re-rendered ones `private, no-store`; always `Vary: Cookie`.
- **Form (D228)**: no JavaScript, `POST /welcome` urlencoded → `parseLandingForm` → 028's schema →
  `waitlist.join({ …, source: 'landing' })`. Every accepted outcome (new, resend, known, existing
  user, honeypot) is `303 /welcome/joined`; a validation failure is a 400 re-render with one
  message per field and the typed values (escaped); a per-IP or per-email refusal is a 429
  re-render with the values, a "Too many tries… about N minutes" notice and `Retry-After`.
- **CSRF**: same-origin posts pass `hono/csrf` because its allowed list holds the origin of
  `API_URL` (the app origin + `/api` in every deployment). If a deployment ever splits origins,
  add `APP_URL`'s origin to `csrfOrigins`.
- **Decision events (D242)**: `landing.render` per GET (`state`, `via` = `root | app | direct`,
  `utmSource`) and `landing.form` per POST (`accepted`, `invalid` with field names only, `refused`
  `per_ip | per_email` at `warn`). Honeypot and existing-user outcomes stay in 028's
  `waitlist.join` events. Queries: `infra/README.md` § Waitlist.
- **Defined term**: the hero's "gobbit" is a `<dfn tabindex="0">` (`public/landing-definition.ts`)
  whose dictionary panel (copy in `hero.definition`) opens on `:hover`/`:focus-within` — CSS only,
  no script. The panel is `aria-hidden` and linked by `aria-describedby`, so the heading's name
  stays the sentence; under 36 rem it spans the heading instead of pointing at the word.
- **Preview image**: `og/landing.png` (1200×630) is rendered by `pnpm og:static`
  (`landingTree()` in `share/og-template.ts`, logo tile before the wordmark, D321) and committed.
  The page header shows the chimney-less logo tile (`/favicon.svg`) before "Gobbit".

## Landing analytics (031, D231–D233, D243, ADR-062)

- **What**: self-hosted Umami (`umami` service, own `umami` database on the shared Postgres)
  counts landing visitors without cookies. Setup and checks: `infra/README.md` § Landing analytics.
- **Tag**: `public/analytics.ts` renders
  `<script defer src="/analytics/page.js" data-website-id data-domains>`; `page.js` injects
  `/stats/script.js` only once the visitor allowed it (opt-in, D281), opens the consent `<dialog>`
  while unanswered and reveals the
  "Analytics" button in the privacy note (035, D264, ADR-068; Do Not Track is not consulted).
  `layout()` adds it only when the page head carries `analytics` (`analyticsHead(env)`, set only
  with `ANALYTICS_SITE_ID`), and only the landing renderer sets it, in every state. Public deck
  pages, error pages, the sitemap and the SPA's `index.html` never carry it (unit, integration and
  `pnpm budget` checks).
- **Proxy**: Caddy sends `/stats/script.js` and `/stats/api/send` to Umami with the prefix
  stripped; any other `/stats/*` is 404, so the dashboard is never on the app origin. The service
  worker's navigation denylist skips `/stats/`.
- **Conversion (D233)**: page views of `/welcome/joined` ÷ unique visitors of `/` and `/welcome`
  in the same period (an Umami funnel). The record is `waitlist_summary`; Umami undercounts.
  Smoke and the operator opt out with `localStorage umami.disabled = 1`.
- **Decision event (D243)**: `analytics.config` once at API start-up (`enabled` with `host`, or
  `disabled`; never the site id), sharing the start-up `bootId` with `registration.mode`.
- **Superseded scope (033)**: "landing only" no longer holds; the app, public pages and share
  previews are measured too, with route patterns only (ADR-066,
  [web-pwa](web-pwa.md#app-analytics-033-d252d258-adr-066)).

## Deviations from the 031 plan

- Caddy uses three `handle` blocks (two proxied paths, then `/stats/*` 404) instead of one
  `@stats` matcher, so the one-day `Cache-Control` applies only to the script.
- `ANALYTICS_UPSTREAM` defaulted to `gobbit-umami:3000` in Compose (a network alias), since `web`
  is also on `dokploy-network`, where another project's `umami` could answer. Since D341 it
  points at the shared Umami's container; the `gobbit-umami` alias lives only in the local overlay.
- Umami v3 images are PostgreSQL-only and drop the `postgresql-` tag prefix: pinned
  `ghcr.io/umami-software/umami:3.4.1`.
- `STATS_HOST` defaults to `gobbit-stats.niranhome.win`, a first-level subdomain so Cloudflare's
  universal certificate covers it.
- The shell check lives in `apps/web/scripts/shell-check.ts` and runs inside `pnpm budget`.
- "No tag elsewhere with the variable set" is an integration test
  (`landing-analytics.int.test.ts`) over the real routes, not only unit tests per renderer.

## Deviations from the 030 plan

- The per-IP check runs inside `POST /welcome` (same 028 bucket, `rate_limit.refused` recorded)
  instead of `public-rate-limit` middleware, so the 429 can re-render the typed values.
- A 429 renders the `invalid` state with a page notice and no field errors.
- `layout()` gained `css` and `headerLink` options and an `imageSize` for the preview image;
  `sitemapXml` takes the root URL first.
- The signed-out home goes to `/welcome?from=app` (keeping `utm_*`), so `via` can tell it apart.
- Caddy uses a named `@welcome` matcher (two paths in one `handle` are not valid Caddyfile) and
  the `X-Gobbit-Via` header carries the `root` rewrite to the API.
- `ButtonLink` gained a `document` prop for links that leave the SPA.
- `/auth/error?reason=closed` shows "Join the waitlist" and "Try again" (029 T032).

## Admin (032, D234–D238, ADR-064)

Platform admins (`PLATFORM_ADMINS`, [auth](auth.md#platform-admins-d234)) work the list from the
PWA at `/admin/waitlist` (linked from Settings → Platform), through `waitlist-admin.service` only:

- `GET /admin/waitlist?status=&kind=&cursor=&limit=` — default `confirmed`, oldest confirmed
  first; `invited` newest invite first, others newest first; keyset cursor, `limit` ≤ 100
  (default 50); `counts` per status for the kind filter.
- `POST /admin/waitlist/{id}/invite` — locks the entry, `users.service.register(email,
  'waitlist_invite')` (or links the existing user), marks it `invited` and mints a `sign_in`
  link valid `WAITLIST_INVITE_TTL_DAYS` (default 7) in one transaction; the "You're in" mail goes
  after commit. `201` first invite, `200` resend (a new link, older ones stay valid); `409`
  `waitlist-not-confirmed` / `waitlist-removed`. A failed send still answers with
  `mailSent: false` and the screen offers Resend. The personal deck appears on first sign-in
  (Phase 3B), not at invite.
- `DELETE /admin/waitlist/{id}` — pending/confirmed → `removed` (`204`, no-op when already
  removed); `409 waitlist-invited` for invited entries.

Each write inserts a `waitlist_events` row (`invited`, `invite_resent`, `removed`, `actor_id` =
the admin) in its transaction and records `waitlist.admin`; each list call records
`waitlist.admin_list`. The web never persists the admin query (`NOT_PERSISTED`). Queries and
alerts: `infra/README.md` § Waitlist admin.

### Deviations from the 032 plan

- The `/admin/*` guard runs before request validation, so non-admins get the same 404 for every
  admin URL; malformed ids are a 404 for admins too.
- The invite registers the user inside the locked transaction; a concurrent deck invite for the
  same address can fail it with a unique-index 500 (retry links the existing user).
- 028's placeholder `markInvited` / `remove` were removed from `waitlist.service`.
- `WAITLIST_KIND_LABELS` / `WAITLIST_STATUS_LABELS` were added to `@gobbit/shared/waitlist-constants`.
- The `@full` e2e journey removes a pending entry (e2e can't read mail); invite → first sign-in is
  an integration test. Details: `specs/032-waitlist-admin/implementation-notes.md`.

## Invite with a deck, Registered (055, D510, D511, D532, ADR-089)

A waitlist invite no longer creates the account. It mails a `sign_in` link (`waitlist_entry_id`) and the account is made when the link is opened, through `users.service.register(email, 'waitlist_invite', { actorId })` under the address lock.

- **Entry columns**: `invite_expires_at` (`WAITLIST_INVITE_TTL_DAYS`), `deck_invite_id` (FK, set null), `invite_mailed_at`, `registered_at`. Migration `0035_waitlist_invite_deck`.
- **Invite body**: optional `{ deckId, role }` (strict; the body may be blank). `GET /admin/decks` feeds the picker (communal decks only).
- **Ride-along deck** (D532): written as a `deck_invites` row by the admin. Role must be `reader` or `editor` (else 409 `/problems/invite-role`). It rides only to an address with no account and never to a platform admin's address; otherwise the invite goes out plain with `deckSkipped` = `account_exists` | `admin_address`. An open invite or a membership on that deck for the address gives `already_invited` | `already_member`. Every skip is a `waitlist.admin` `deck_skipped` decision event.
- **Owners** see the ride-along as a pending invite from the admin (the address is never shown to them) and can cancel it; their re-invite takes it over and detaches it from the entry.
- **Opening the link**: lock the address, then the entry; refuse when it is not invited, expired or its admin is no longer a platform admin (D531). Register, accept the entry's own ride-along if live, land on that deck, else on the personal deck.
- **Resend** renews `invite_expires_at` and the open ride-along, expires older unused links, and makes the resender the inviter.
- **Registered** (D511): `register()` sets `registered_at` on the address's invited entry through any door. Status stays `invited`; the list counts `registered`, the row shows "Registered" and offers no resend. Decision event `waitlist.registered`.
- **A link the person asked for** (sign-in form) signs in only; it is told apart from the admin-mailed link by `requested_ip` being null (a marked shortcut in `auth.service.ts`).

**Runbook** (invites that expired unregistered; renewed invites leave this count, so add the `resent` `waitlist.admin` events with `wasExpired: true` from the logs):

```sql
select count(*) from waitlist_entries
where status = 'invited' and registered_at is null and invite_expires_at < now();
```

**Legacy overcount**: entries invited before 055 already have an account and no `registered_at`, so "invited, not registered" overcounts them; they keep the plain resend and never carry a deck.

## Deviations from the 028 plan

- The confirm keeps the token hash on the row (status moves to `confirmed`), so a reused link reads
  as `used`, not `unknown`.
- The hash helper is `createLogHash(key)(kind, value)` (the key is injected once in services).
- The per-email check uses `rateLimits.check` instead of `enforce`, so the refusal is recorded
  before the 429 is thrown.
- The per-IP limiter is registered on `/waitlist/*` only: Hono's `/waitlist/*` also matches
  `/waitlist`, and a second registration counted each join twice. Its options stay local to
  `createApp`; 030 attaches its form route in the same place.
- `waitlistJoinSchema` trims and lower-cases the email before validating it.
- `markInvited` / `remove` existed in the service without decision events; 032 replaced them with
  `waitlist-admin.service` (admin actor, decision events).
