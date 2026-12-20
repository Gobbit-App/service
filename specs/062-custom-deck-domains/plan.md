# Implementation Plan: Custom deck domains

**Branch**: `062-custom-deck-domains` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 12 (community go-list Track J: J1, demos J3–J9, H10)

**Input**: Feature specification from `/specs/062-custom-deck-domains/spec.md`

## Summary

A platform admin assigns a subdomain to a shared or communal deck. Once the community adds one CNAME,
Cloudflare for SaaS issues the certificate and routes the hostname to the service. From then on the
hostname is a white-labelled Gobbit for that one deck:

- strangers see the deck's public pages at the root, with no `/p/<slug>` prefix;
- members sign in there, or arrive signed in from the main app through a one-way hand-off;
- every deck action works there;
- every link for the deck names the domain;
- the deck no longer works from the main domain, apart from admin work and the account features that
  cover it.

Three rules carry the security (ADR-095):

1. **The host is resolved once and never trusted** (D597). One middleware maps `Host` to one of: the
   main domain, an active deck domain, "not connected" (503) or "misdirected" (421). Every URL is built
   from the stored hostname.
2. **Sessions and sign-in tokens are bound to a domain in the database** (D598, D600, D601), through
   `sessions.domain_id` and `magic_links.domain_id`. A session or link used on the wrong host counts
   as no session.
3. **Scoped sessions are deny-by-default per route** (D599). Every route is classified, and a test
   fails on an unclassified one. `authorize()` refuses other decks to a scoped session, and refuses the
   domain's deck to a main-domain session.

Removal, and a definitive failure reported by Cloudflare, end the domain's sessions, unused sign-in
links and exposed invite links in the same transaction (D598, D603). Only a platform admin restores a
failed domain (D615). On a deck host the session cookie is `__Host-` prefixed and CSRF accepts exactly
the deck origin, because sibling subdomains are the same site (D598, D614). Environments cannot touch
each other's domains (D616). The security review of 2026-12-12 is folded in: see "Deck-host surface
review" and the residual risks in research.md.

## Starting point

- main @ `11d3153` (061 Hebrew reader spec merged). The latest migration is `0040_account_deletion`.
- **One origin.** No code reads `Host`. Every URL comes from `APP_URL` or `API_URL`, in about ten
  places: `share/wiring.ts`, `services/index.ts` (4), `worker.ts`, `push/push-wiring.ts`,
  `waitlist.service`, `landing.ts` and `public/analytics.ts`. Public paths are built only by
  `publicPath`/`publicUrl` (D177).
- **Sessions** have no host or deck. Cookies take `COOKIE_DOMAIN`. CSRF and CORS use static origin
  lists.
- **Access**: every deck action goes through `authorize()` / `resolveRole()` (38 call sites). Platform
  admin routes sit behind the `/admin/*` guard. `GET /decks` lists decks by membership.
- **Infra**:
  - Caddy has one `:80` site that accepts any host (landing rewrite, SPA fallback, CSP
    `connect-src 'self'`).
  - Traefik routes only `Host(${PUBLIC_HOST})`.
  - Production sits behind Cloudflare.
  - Track I (VM, tunnel, product domain) is not done.
- **Web**: TanStack Router 1.171, which has `rewrite`; `/d/$slug/*` routes and `deckHref`; a static
  VitePWA manifest; a service worker with a `/p/` navigation denylist.
- **Relevant decisions**: ADR-056 (public reads), D177–D181 (public pages, `publicUrl`), ADR-087 (deck
  language), ADR-091 (Google on main only), ADR-092 (metrics labels), ADR-093 (deck lifecycle), D23
  (magic links), D35 (404 hides existence).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi`, Drizzle, pg-boss, React + Vite + TanStack
Router/Query, Caddy, Traefik. **New direct dependency**: `tldts` in `apps/api`, for apex detection
that knows public suffixes (D611). It is already in the lockfile through jsdom.

**Storage**: PostgreSQL 17.

- New tables `deck_domains` and `deck_domain_changes`.
- `domain_id` added to `sessions`, `magic_links` and `push_subscriptions`.
- `magic_link_purpose` gains `handoff`.

See [data-model.md](data-model.md).

**External service**: the Cloudflare for SaaS custom hostnames API (five calls, D602). Off unless
configured (D612).

**Testing**: Vitest (unit; integration with Testcontainers) and Playwright `@smoke` / `@full`.

- A `fake-cloudflare` service in the e2e overlay; its sibling is `e2e/fake-google`.
- Chromium resolves `*.localhost` to loopback, so e2e uses `<name>.localhost:<web port>` as the custom
  host, with no DNS and no `/etc/hosts` change.

**E2E tier**: smoke for one journey, full for the rest.

- **Smoke**:
  1. An admin assigns `recipes.localhost` and the fake turns it active.
  2. A stranger sees the public root there.
  3. A member signs in by mail on that host.
  4. The scoped session lists one deck and is refused an account action.

  Reason: the journey crosses the deployment boundary (Caddy, host resolution) and changes sign-in, a
  critical journey (constitution V).
- **Full**:
  - the hand-off;
  - main-domain 301s and refusal;
  - removal and failure ending sessions;
  - unknown host 421, and "not connected";
  - invites on the domain, and the waitlist from the domain;
  - the manifest.

**UI reference**:

- Admin `/admin/domains` → `admin/WaitingDecksScreen.tsx` (list rows, one form, inline refusal).
- Deck settings domain row (read-only) → `deck-admin/OwnershipSection.tsx` (section plus read-only
  text).
- Sign-in screen on a deck host → `routes/sign-in.tsx` + `SignInForm` with the deck-language `copy`
  prop (054), and no Google button.
- "Continue on the main site", shown when an account action is refused on a deck host → `JoinScreen`
  (one message, one primary button, a document link).
- Main-app deck list entry for a deck with an active domain → the existing deck switcher row, which
  opens through the hand-off.
- "Powered by Gobbit" footer → the public pages footer in `public/layout.ts`; in the SPA, the existing
  footer link style.
- "Not connected" page → the API's plain error page (`/auth/error` style).

No new tokens, breakpoints or layout patterns. The deck-host surfaces (sign-in, not connected, footer,
continue-on-main) get `en` and `he` copy as `Record<Language, T>` (ADR-087). The admin screen stays in
English.

**Target Platform**: Docker Compose on Dokploy behind Cloudflare; PWA on Android Chrome (iOS where
stated)

**Project Type**: pnpm monorepo (API + worker, PWA, shared packages)

**Performance Goals**:

- A stranger on a phone sees the first page within 3 s (SC-006): the existing public page plus one
  indexed hostname lookup.
- Pending domains turn active within an hour (SC-001), with a check every 10 minutes.

**Constraints**:

- web initial bundle ≤ 150 KB gzip: the admin screen is a route chunk, and the rewrite is a few lines
  in router setup;
- same origin on every host (no CORS);
- the main host makes no extra query per request;
- works with no Cloudflare credentials (the feature is off, D612), no AI keys and no Cloudinary.

**Scale/Scope**: one communal deck at launch; at most 100 hostnames (Cloudflare's free allowance).

## Constitution Check

_GATE: passed before Phase 0; re-checked after Phase 1 design (below the table)._

| Principle | How this plan complies |
| --- | --- |
| I. Layered API | New routes `admin-domains.ts` and the hand-off route in `decks.ts` parse only. `domains.service` (assign, check, remove, `deckOrigin`) holds the rules; `deck-domains.repo` and `deck-domain-changes.repo` hold the SQL. Host resolution is middleware that calls the repo through the service. The scope check lives in `authorize()`. |
| II. One source of truth | `@gobbit/shared` holds the `deck-domain` DTOs (admin list, assign body, refusal reasons), `DeckDto.domain`, `config.host` and the `account-action` problem. Then `pnpm api:openapi`. |
| III. Invariants in the database | Migration `0041` + down file: unique `deck_id`; unique lowercase `hostname`; FKs that cascade sessions, links and push subscriptions with their domain; CHECK `handoff → domain_id`; a CHECK on the audit `reason`. |
| IV. Private by default | Deny-by-default route classes, every non-deck route listed (D599). Sessions and tokens are bound to a host (D598, D600); `__Host-` cookie and exact-origin CSRF on deck hosts (D614). Unknown hosts get 421 and nothing is built from them. "Not found" on a deck host hides other decks; the deck host's own deck is disclosed by design (residual risks). A scoped `GET /me` omits `location`. No hostname in a metric label. Failure ends sessions, links and exposed invite links; restore needs an admin (D615). |
| V. Tests at the right tier | Unit: hostname rules, the status rule, the rewrite, route classification. Integration: host resolution, scope over every route class, hand-off, removal and failure, links. `@smoke` one journey, `@full` variants. Traceability below. |
| VI. Lean, offline-first web | One build. The rewrite and host config are tiny. The admin screen is lazy-loaded. Network-first navigations on deck hosts keep the app working offline (D608). |
| VII. Simple, optional, deployable | Off without the Cloudflare env vars, which **need approval** (below). One new dependency (`tldts`). One new queue. Deploy order in Rollout. |
| VIII. Accountable by default | Accountability table: domain changes (audit rows), assign refusals, checks, scope refusals, hand-offs, sessions ended, misdirected count. The check interval and hand-off TTL are code constants (Settle before starting #6). |
| IX. Reuse before writing | Reuses: `magic_links` + `consume` for the hand-off; `authorize()` as the single scope gate; `publicUrl`/`publicPath`; the `/admin/*` guard; the `deck_owner_changes` audit shape; the `personal-data.ts` classification-test pattern; the Google client's fetch pattern; the `fake-google` e2e pattern; TanStack `rewrite`; Caddy `forward_auth`; `decisionLogger`. Pruned list below. |
| X. One UI system | UI reference filled. Only `ui/` primitives and tokens. Each UI task brings phone and desktop screenshots, light and dark. |

**Post-design re-check**: passes. The env vars are approved (VII), the limits stay code constants
(VIII), and all three spec gaps are settled; the tunnel spike passed; nothing blocks `/speckit-tasks`.

The new dependency `tldts` is justified in D611.

### Pruned (constitution IX)

- **Our own DNS/CNAME lookup**: Cloudflare's status is authoritative and sees proxied zones (D603).
- **A `handoffs` table**: a `magic_links` purpose does the job (D601).
- **A host cache with invalidation**: one indexed query, for non-main hosts only (D597).
- **A second route tree for deck hosts**: the router's `rewrite` (D605).
- **A per-deck icon, theme or mail sender**: the spec asks for the name only (FR-017, out of scope).
- **A Cloudflare SDK**: five fetch calls (D602).
- **An env var for the CNAME target**: read from the fallback origin (D602).
- **An env var for the stuck-domain alert threshold**: a monitoring rule (D613).
- **Owner self-serve domain setup**: out of scope (spec).
- **Webhooks from Cloudflare**: polling meets SC-001 and SC-004 (D603).
- **A "ready to restore" column or status**: the restore call checks Cloudflare live (D615).
- **A zone-mismatch startup guard**: needs a new env var to compare against; the per-environment token
  scope is the control (D616).
- **Caddy or Traefik host lists**: `forward_auth` asks the API (D606).

## Env vars (constitution VII): approved 2026-12-12

| Name | Purpose | Default | Required? |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Bearer token for the SaaS zone's custom hostnames API ("SSL and Certificates: Edit" on that zone only). Secret. One per environment, never shared or copied (D616). | none | Optional; custom domains are off without it (D612) |
| `CLOUDFLARE_ZONE_ID` | The SaaS zone whose custom hostnames and fallback origin are used | none | Optional; needed together with the token |
| `CLOUDFLARE_API_URL` | Base URL of the API; e2e points it at `fake-cloudflare`, as `GOOGLE_ISSUER_URL` does for Google | `https://api.cloudflare.com/client/v4` | Optional |

Each goes into `env.ts`, `README.md`, `infra/docker-compose.yml` and a `CHANGELOG.md` entry. None
blocks a deploy, because the feature stays off without them.

## Limits (code constants, settled 2026-12-12)

These go in `@gobbit/shared/limits.ts` (env vars only if operation shows a need):

- `HANDOFF_TTL_MS = 60_000` (D601);
- `DOMAIN_CHECK_PENDING_CRON`: every 10 minutes (D603);
- `DOMAIN_CHECK_ACTIVE_CRON`: hourly (D603, security review 2026-12-12; FR-003 asks for at least
  daily);
- `DOMAIN_SWEEP_CRON`: daily (orphan sweep, D603).

## Decisions this plan pins down

| ID | Decision | ADR? |
| --- | --- | --- |
| D597 | Host resolved once per request, first in the chain, from `Host` only, exact main match: main, active deck, not connected (503) or misdirected (421); URLs from the stored hostname | yes → ADR-095 |
| D598 | `sessions.domain_id`; the wrong host means no session; `__Host-gobbit_session` on deck hosts; failure revokes sessions, expires the domain's magic links and revokes exposed invite links in the same transaction; `Clear-Site-Data` on sign-out | yes → ADR-095 |
| D599 | Every route classified (`deck`, `scoped-ok`, `account`, `admin`, `anon`/`auth`, `main-only`), each non-deck route listed with its narrowing; an unclassified route fails a test; the scope check and the main-domain refusal live in `authorize()` | yes → ADR-095 |
| D600 | `magic_links.domain_id`; consume refuses the wrong host; invite links redirect 302 no-store; callback `Location` is relative | yes → ADR-095 |
| D601 | Hand-off = a magic link with purpose `handoff`, 60 s, created by a main-domain session only | yes → ADR-095 |
| D602 | Cloudflare client: plain fetch to a configured base URL, as the Google client does; CNAME target = fallback origin | no |
| D603 | Cloudflare's status is authoritative; only a definitive answer fails a domain; checks every 10 min for pending, hourly for active; orphan sweep only over ids this database recorded | yes → ADR-095 |
| D604 | A deck soft delete removes the domain; erase cascades and the sweep cleans Cloudflare; an offline deck shows "not connected" | no |
| D605 | One SPA; `config.host`; router `rewrite` `/x` ↔ `/d/<slug>/x`; account links go to `mainUrl` | no |
| D606 | Caddy `forward_auth` to the API's `/host` (also reachable as `/api/host`, harmless, `anon`); cookie matchers for both names; on a deck host, public paths without a cookie go to the API; Traefik catch-all without ACME | no |
| D607 | `deckOrigin()` resolver; `publicPath` host mode; page cache key by host; sitemap per host; main-domain 301 (1-day cache) for public pages, 302 no-store for share and invite links | no |
| D608 | Network-first navigations in the service worker on deck hosts | no |
| D609 | `push_subscriptions.domain_id`; notify filters by the deck's active domain | no |
| D610 | Manifest per deck host from the API; title, site name, footer; Gobbit icon kept; analytics per host | no |
| D611 | `tldts` apex rule and hostname validation | no |
| D612 | Off until both Cloudflare vars are set | no |
| D613 | Accountability events, audit rows, gauges with fixed labels | no |
| D614 | CSRF per resolved host: exactly the deck origin on a deck host, `same-site` refused; login CSRF accepted as pre-existing | yes → ADR-095 |
| D615 | Only a platform admin restores a failed domain (`POST /admin/domains/{id}/restore`, PATCH or re-create, audit with the admin) | yes → ADR-095 |
| D616 | Environments isolated: one zone and token per environment; Cloudflare calls and the sweep only touch ids this database recorded; no environment under another's `COOKIE_DOMAIN` | yes → ADR-095 |

## Project Structure

### Documentation (this feature)

```text
specs/062-custom-deck-domains/
├── spec.md
├── plan.md              # this file
├── research.md          # D597–D616
├── data-model.md
├── quickstart.md
├── contracts/api.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
packages/db/
├── migrations/0041_custom_deck_domains.sql (+ down/)
└── src/schema/deck-domains.ts, deck-domain-changes.ts; sessions.ts, magic-links.ts, push-subscriptions.ts (domain_id)

packages/shared/src/
├── deck-domain.ts                # DTOs, refusal reasons, hostname shape
└── limits.ts                     # HANDOFF_TTL_MS, check crons

apps/api/src/
├── domains/cloudflare.ts         # five calls (D602)
├── domains/hostname.ts           # D611 rules (tldts)
├── domains/deck-origin.ts        # deckOrigin(), origin objects for publicUrl (D607)
├── services/domains.service.ts   # assign, check, remove, status rule; audit + events
├── services/domains.events.ts
├── repositories/deck-domains.repo.ts, deck-domain-changes.repo.ts
├── middleware/host-resolve.ts    # D597 (+ /host for Caddy)
├── access/route-scope.ts         # D599 classes (+ test over app.routes)
├── access/authorize.ts           # scope + main-domain refusal
├── middleware/session-auth.ts, csrf.ts; lib/cookies.ts, auth-redirect.ts  # domain binding, __Host- cookie, per-host CSRF origin, relative callback Location
├── services/auth.service.ts      # magic link + consume with domain, hand-off create
├── routes/admin-domains.ts; routes/decks.ts (handoff); routes/config.ts (host)
├── public/public-url.ts, page-cache.ts; services/public-pages.service.ts; share/*   # host mode, 301s
├── services/index.ts, worker.ts, push/push-wiring.ts, notify/*                     # origins via deckOrigin, push filter
├── routes/manifest.ts            # deck manifest (D610)
├── jobs/domain-check.ts (+ queues.ts, ensure-queues.ts)
└── privacy/personal-data.ts      # classify new tables

apps/web/src/
├── admin/DomainsScreen.tsx, domains-queries.ts; routes/admin.domains.tsx
├── deck-admin/DomainSection.tsx
├── app/host.ts                   # config.host, router rewrite, mainUrl links
├── sign-in / JoinScreen-style continue-on-main; deck switcher link via hand-off
└── sw.ts, sw-routes.ts           # network-first on deck hosts

apps/web/Caddyfile                # forward_auth for navigations, deck-host public paths
infra/docker-compose.yml          # Traefik catch-all router; CLOUDFLARE_* (after approval)
infra/docker-compose.e2e.yml      # fake-cloudflare
e2e/fake-cloudflare/server.mjs; e2e/tests/smoke/custom-domain.spec.ts; e2e/tests/full/custom-domain-*.spec.ts

docs/design/custom-domains.md (new), docs/design/metrics.md, docs/adr.md (ADR-095), docs/architecture.md (1–2 lines + index row), infra/README.md (operator steps), CHANGELOG.md
```

**Structure Decision**: existing layers only. A new `apps/api/src/domains/` folder holds the three
pure helpers. Everything else extends the files that already own the concern.

## PR split (small PRs per stream)

Each PR is green on its own. The feature stays off in production until PR 4 merges (D612).

1. **Domains admin**:
   - migration, `deck_domains` and its audit table;
   - Cloudflare client, hostname rules, `domains.service`;
   - admin routes and screen (assign, check, restore, remove), the deck settings row;
   - the orphan sweep limited to recorded provider ids (D616);
   - the `domain-check` job, metrics, `fake-cloudflare`.

   Host resolution answers 421 for any non-main host.
2. **Host and sessions**:
   - host resolution (main, deck, not connected);
   - `domain_id` on sessions and magic links, scoped auth;
   - route classification and the SC-002 test;
   - `authorize()` scope and the main-domain refusal;
   - `host-resolve` first in the chain, per-host CSRF (D614), `__Host-` cookie, relative callback
     redirects, `Clear-Site-Data` on sign-out;
   - failure ends sessions, magic links and exposed invite links (D598);
   - sign-in and hand-off on deck hosts, Google refused;
   - Caddy `forward_auth`, the Traefik catch-all;
   - the SPA's `config.host`, rewrite and continue-on-main;
   - the `@smoke` journey.
3. **Links follow the deck**:
   - `deckOrigin`, public pages on the host;
   - page cache and sitemap per host, main-domain 301s and 302s (D607);
   - share previews, invites, notification links;
   - push `domain_id` and its filter.
4. **White-label and offline**:
   - manifest, title and site name, footer;
   - service worker network-first;
   - analytics per host, privacy and take-down links;
   - `@full` variants, docs close-out.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
| --- | --- | --- |
| FR-001 admin only; others 404 | `/admin/*` guard | `admin-domains.int.test.ts` int |
| FR-002 refusals (personal, apex, taken, deck has one, main domain or under it) | `hostname.ts`, `domains.service.assign`, unique indexes | `hostname.test.ts` unit; `admin-domains.int.test.ts` int |
| FR-003 active only with CNAME + cert; checks every 10 min (pending), hourly (active) and on demand | status rule (D603), `domain-check` job | `domains.service.test.ts` unit (every Cloudflare state); `domain-check.int.test.ts` int (fake) |
| FR-004 owners see the domain read-only | `DeckDto.domain`, `DomainSection` | `DomainSection.test.tsx` unit |
| FR-005, FR-021, SC-003 removal or failure ends sessions, the domain's unused magic links and the invite links made while active; a restored domain keeps them ended | same-transaction revoke, expire and cascade (D598) | `domain-sessions.int.test.ts` int (a link mailed and an invite link made while active fail after failure, on both hosts); `custom-domain-lifecycle.spec.ts` @full |
| FR-021 only an admin restores a failed domain; checks never do | status rule, `POST /admin/domains/{id}/restore` (D615) | `domains.service.test.ts` unit (failed + active pair stays failed); `admin-domains.int.test.ts` int (restore 200 with actor, 409 `not_ready`, re-create after a 404, non-admin 404) |
| D603 a network error never fails a domain | status rule | `domains.service.test.ts` unit |
| FR-025 environments isolated; the sweep deletes only ids this database recorded | `domains.service.sweep` (D616) | `domain-check.int.test.ts` int (a hostname in the fake zone with an unknown id survives the sweep) |
| D597 host normalisation fails closed; `X-Forwarded-Host` ignored; `/health` on any host | `host-resolve` | `host-resolve.int.test.ts` int (`<MAIN>:443` and uppercase → main; `x.<main>`, `<main>.evil.test`, trailing junk → 421; `X-Forwarded-Host: <deck host>` with `Host: evil` → 421) |
| D598 `__Host-` cookie on deck hosts; a tossed plain `gobbit_session` is ignored there; sign-out clears site data | `lib/cookies.ts`, `session-auth` | `auth-domain.int.test.ts` int; @smoke (cookie set and used over `http://*.localhost`) |
| D614 CSRF exact origin per host | `csrf` with a per-request origin | `csrf.domain.int.test.ts` int (sibling origin 403, `same-site` 403, cross-host 403, bearer beats cookie) |
| D600 callback `Location` relative; `next` cannot leave the host | `auth-redirect.ts`, `safeNextPath` | `auth-domain.int.test.ts` int (`next=//evil.test` → `/`) |
| FR-006, FR-007 one deck at the root; strangers see the public allow-list; other decks 404 | `host-resolve`, public-pages host mode | `host-resolve.int.test.ts` int; `custom-domain.spec.ts` @smoke |
| FR-008 unknown host 421, failed 503, nothing built from `Host` | `host-resolve` | `host-resolve.int.test.ts` int (a hostile `Host` never appears in any body or header) |
| FR-009 a deck-host sign-in link names the host; its session works only there | `magic_links.domain_id`, `authenticate` | `auth-domain.int.test.ts` int; @smoke |
| FR-010, SC-002 scoped session: every deck action for its deck, every account action refused, one deck listed | `route-scope.ts` + `authorize()` + the services named in D599 for `scoped-ok` | `route-scope.test.ts` unit (every route classified); `scoped-session.int.test.ts` int (one request per route class, per refused account route, and per `scoped-ok` route asking for another deck's resource → 404); @smoke |
| FR-011 account actions and "Open my deck" lead to the main domain; no main session from a deck host | web `mainUrl` links; `handoff` is `account` class; consume on main refuses `domain_id` | `host.test.ts` unit; `auth-domain.int.test.ts` int |
| FR-024 hand-off is single use, 60 s, bound to deck and host; one account | `magic_links` `handoff` | `handoff.int.test.ts` int (used, expired, tampered, wrong host, not member); `custom-domain-handoff.spec.ts` @full |
| FR-012 no Google on a deck host | route 404 on deck host; sign-in without the button | `auth-domain.int.test.ts` int; `SignInForm` unit |
| FR-013 registration gate unchanged; waitlist links on main; deck-language copy | `requestMagicLink` | `auth-domain.int.test.ts` int; `custom-domain-waitlist.spec.ts` @full |
| FR-014, SC-005 links use the domain while active, the main domain otherwise | `deckOrigin` at every builder | `deck-origin.int.test.ts` int (shares, invites, mails, notifications, sitemap) |
| FR-015 main domain: 301 (1-day cache) for public pages, 302 no-store for share and invite links; deck actions refused; listed as a link; admin, export, deletion and ingest tokens still work | public-pages redirects (D607), `authorize()` `deck_on_domain`, exemptions | `main-domain-refusal.int.test.ts` int (status codes and `Cache-Control`); `custom-domain-redirects.spec.ts` @full |
| FR-016 sitemaps per host | sitemap service | `public-pages.int.test.ts` int |
| FR-017 title, site name, manifest name, start page, footer | manifest route, layout, SPA title | `manifest.int.test.ts` int; `custom-domain-install.spec.ts` @full (manifest fields) |
| FR-018, SC-007 the installed app opens offline on the last category | SW network-first + persisted cache | `sw-routes.test.ts` unit; manual Android check (quickstart) |
| FR-019 privacy and take-down reachable; analytics per host | footer links; tracker `data-domains` | `analytics` unit; layout unit |
| FR-020 MCP not found on deck hosts; webhooks, `/welcome` and Google too (`main-only`) | host-resolve allow-list | `host-resolve.int.test.ts` int |
| Another deck is never reachable on a deck host: `/api/public/<other>`, `/p/<other>`, `/s/<other deck's card>`, `/invites/preview` for another deck | public-pages host mode, D599 | `host-resolve.int.test.ts` int |
| FR-022 an offline deck shows "not connected"; a deleted deck loses its domain; hand-over leaves it unchanged | `host-resolve`, deck delete in `domains.service` | `domain-lifecycle.int.test.ts` int |
| FR-023 push from the deck host only while active | `push_subscriptions.domain_id` + notify filter | `notify.domain.int.test.ts` int |
| Every new table classified | `personal-data.ts` | `personal-data.int.test.ts` int |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Domain assigned or refused | `domain.assign` + `deck_domain_changes` (`assigned`) | accepted · refused · personal_deck, apex, invalid_hostname, main_domain, hostname_taken, deck_has_domain, not_configured, provider_error | requestId, deckId, domainId, actorId | info / warn on provider_error | instance | any provider_error | `admin-domains.int.test.ts` |
| Status check | `domain.check` + `deck_domain_changes` on change (`activated`, `failed`, `restored`) | changed · unchanged · error | jobId/requestId, domainId, from, to | info / warn on failed, error | instance; gauges | any `failed`; error > 3 in a row; `gobbit_deck_domain_oldest_seconds{status="pending"}` > 24 h; `{status="failed"}` > 3 d | `domains.service.test.ts`, `domain-check.int.test.ts` |
| Restore requested | `domain.restore` + `deck_domain_changes` (`restored`, admin as actor) on success | accepted · refused · not_ready, not_failed, provider_error | requestId, domainId, actorId | info / warn on refused | instance | none (admin-driven) | `admin-domains.int.test.ts` |
| Domain removed, or dropped with its deck | `deck_domain_changes` (`removed`, `deck_deleted`) | removed | requestId, domainId, deckId, actorId | info | instance | none | `admin-domains.int.test.ts`, `domain-lifecycle.int.test.ts` |
| Sessions, links and invite links ended by removal or failure | `domain.sessions_ended` + `deck_domain_changes.sessions_ended`, `links_expired`, `invite_links_revoked` | ended | domainId, counts | warn | instance | any on `failed` | `domain-sessions.int.test.ts` |
| Orphan hostname deleted, or skipped as not ours | `domain.sweep` | deleted · skipped · unknown_provider_id | jobId, provider id | info / warn on skipped | instance | any skipped (another environment's hostname in this zone) | `domain-check.int.test.ts` |
| Form POST refused by CSRF on a deck host | `csrf` (existing `csrfRejected` problem) | refused | requestId, host kind | info | rate | > 20/h | `csrf.domain.int.test.ts` |
| Scoped or main session refused | `session.scope` | refused · account_action, other_deck, wrong_host, deck_on_domain | requestId, userId, sessionId, domainId, route pattern | info | rate | > 50/h | `scoped-session.int.test.ts`, `main-domain-refusal.int.test.ts` |
| Hand-off | `auth.handoff` | accepted · issued · refused · used, expired, invalid, wrong_host, not_member, no_domain | requestId, userId (when known), domainId | info / warn on refused | rate of refused | refused > 20/h | `handoff.int.test.ts` |
| Sign-in link opened on the wrong host | `auth.consume` (existing) | refused · wrong_host | requestId, domainId | warn | rate | > 10/h | `auth-domain.int.test.ts` |
| Misdirected request | `gobbit_misdirected_requests_total` (counter, no labels; no person behind it) | — | — | — | rate | > 100/h | `host-resolve.int.test.ts` |

**Operator controls**: the alert thresholds are monitoring rules (K3), changed without a deploy. The
runbook (`docs/design/custom-domains.md` and `infra/README.md`) covers:

- assigning, re-checking and removing a domain;
- `pnpm job:run domain-check-pending` (or `domain-check-active`, `domain-sweep`) to run a check now;
- what "failed" and "not connected" mean;
- the one-time Cloudflare zone setup (fallback origin, token scope) and the tunnel ingress rule;
- restoring a failed domain: confirm with the community, out of band, that it still controls the
  domain before pressing Restore (D615);
- environments: one SaaS zone and one token per environment, never shared or copied; no environment
  under another's `COOKIE_DOMAIN`; no cache rule in the zone for `/api` or HTML (D616).

## Rollout

- **Migration**: `0041_custom_deck_domains`, additive. The `domain_id` columns are nullable, so every
  existing session, link and subscription stays a main-domain one. The down file:
  - refuses while any `deck_domains` row exists;
  - drops the columns and the tables;
  - removes the enum value by recreating the type.
- **Env / config**: three new optional vars, after approval, plus a `CHANGELOG.md` entry (not a deploy
  blocker). Production sets them only after PR 4 is deployed.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order**: PRs 1–4 in order, then the operator steps:
  1. Cloudflare zone setup: the fallback origin, and a token scoped to that zone.
  2. The tunnel's catch-all ingress rule.
  3. The env vars.
  4. The first domain, which J2 picks.
- **Track I**: the demos need it done (spec Assumptions).

## Risks

| Risk | Likelihood / impact | Mitigation |
| --- | --- | --- |
| A new route ships unclassified and is reachable from a scoped session | M / H | the classification test fails the build (D599) |
| A link builder still reads `APP_URL` directly and names the main domain | M / M | `deckOrigin` is the only origin for deck links; an int test covers every builder; grep for `APP_URL` in link code at review |
| Production's tunnel lacks the catch-all rule, so custom hosts 404 | M / H | spike confirmed the catch-all keeps `Host` (Settle #1); Track I (I4) adds it as the last ingress entry; the first-domain runbook checks it with `curl` |
| A Cloudflare outage fails domains and ends sessions | L / H | only definitive answers fail a domain (D603) |
| The service worker serves the app shell where a stranger expects the public page | M / L | network-first on deck hosts (D608); an @full test with an installed worker |
| Cookie collision when `COOKIE_DOMAIN` covers a custom host | L / M | host-only cookies on deck hosts; names under the main domain are refused (FR-002) |
| A hostile `Host` reaches a URL or a log line | L / H | only the resolved-host object is used; an int test sends a hostile `Host` value |
| A sibling subdomain of the community's domain forges a form POST or tosses a cookie | M / H | exact-origin CSRF, `same-site` refused (D614); `__Host-` cookie, the plain name ignored on deck hosts (D598) |
| A repointed domain captures tokens and cookies before the check sees it | L / H | hourly check; failure ends sessions, links and exposed invite links; scoped sessions reach one deck; residual risk in ADR-095 |
| A domain that changed hands is restored automatically | L / H | only an admin restores (D615) |
| Staging deletes or changes production's hostnames | L / H | separate zone and token per environment; calls and sweep only over recorded ids (D616) |
| `host-resolve` moving first breaks internal probes that send `Host: api:3000` | M / M | `/health` answers on any host (D597) |

## Deck-host surface review (security review 2026-12-12)

Every surface a deck host exposes beyond the deck routes, and the rule for it. Each row has a test in
the traceability table.

| Surface | Rule on a deck host | Decision |
| --- | --- | --- |
| `Host` parsing | `Host` only; lowercase, no port or trailing dot; exact main match; anything else 421 | D597 |
| `/health` | answers on any host, no deck data | D597 |
| `/host` (`/api/host`) | `anon`, per-IP rate limit; reveals only the host kind | D606 |
| Form POSTs | exact deck origin; `same-site` refused | D614 |
| Session cookie | `__Host-gobbit_session` only | D598 |
| `/auth/callback` | link bound to the host; relative `Location`; `next` stays on the host | D600 |
| Login CSRF (sign-in link, hand-off) | accepted, pre-existing class | D614 |
| `/webhooks/*`, `/welcome`, `/auth/google/*`, MCP | 404 (`main-only`) | D599 |
| `/waitlist`, sign-in gate | allowed; mails stay on the main domain | FR-013 |
| `/public/{slug}*`, `/p/*`, `/s/*`, `/invites/preview` | the host's deck only, anything else 404 | D599, D607 |
| `/stats/*` analytics proxy | as on main; no deck data in payloads | D610 |
| `/metrics` | never public, as today (`METRICS_PORT`, internal) | ADR-092 |
| `/config` | `host` computed per request, never from the in-process cache | D605 |
| Response headers | the Caddy block applies to every host: CSP with `frame-ancestors 'none'` (no framing), `nosniff`, `Referrer-Policy strict-origin-when-cross-origin` | as today |
| HSTS | not added by this feature; if ever added on a deck host, never `includeSubDomains` or `preload`, which would bind the community's other subdomains | — |
| Edge cache | Cloudflare caches neither HTML nor JSON by default; the runbook forbids zone cache rules on `/api` or HTML, since deck-host `/` differs by cookie | D616 runbook |
| Browser storage after a domain changes hands | cleared on sign-out; otherwise a residual risk | D598 |
| Redirects from the main domain | public pages 301 with a 1-day cache; share and invite links 302 no-store | D607 |

## Settle before starting

1. [x] **Tunnel routing (Track I)**: confirmed 2026-12-12 (research, "Tunnel spike"). A catch-all
   `cloudflared` ingress rule keeps the custom host in `Host`. Production's tunnel needs that rule as
   its last entry, to `web` (Track I, I4). How quickly a removed CNAME shows as `moved` is not yet
   measured; the hourly check of active domains bounds it.
2. [x] **Env vars**: approved as listed above (2026-12-12).
3. [x] **Bearer and CLI access**: accepted as a known limit, documented in the runbook. Production should
   not rely on the CLI; web import works on the domain (2026-12-12).
4. [x] **Member lookup**: `POST /members/lookup` is `scoped-ok`; the email preview is limited to mates
   in this deck (2026-12-12).
5. [x] **`GET /me` for a scoped session**: identity, names, username, avatar, reader language, consent
   and the person's own email, but not `location`. Why: the community controls the domain's DNS. If it
   repoints the CNAME to its own server, it can get a certificate for the name and read members'
   cookies and responses there until the next check sees `moved`. A scoped session should expose only
   what the deck needs. `location` is the one owner-only profile field (D417–D429), and editing it is
   an account action on the main domain anyway. Agreed 2026-12-12.
6. [x] **Limits**: code constants for now (2026-12-12).
7. [x] **ADR number**: ADR-095, still free on `origin/main` (2026-12-12).
8. [x] **Security review** (2026-12-12): scoped-ok routes each narrowed and tested (D599); failure ends
   magic links and exposed invite links (D598); `__Host-` cookie (D598); 302 no-store for token
   redirects (D607); `/api/host` corrected (D606); `Clear-Site-Data` and residual risks (D598,
   research); admin-approved restore (D615); environment isolation (D616); CSRF per host (D614);
   deck-host surface review (below).

## Complexity Tracking

| Violation | Why needed | Simpler alternative rejected because |
| --- | --- | --- |
| New dependency `tldts` | Apex detection must know public suffixes such as `co.uk`; a label count gets it wrong (D611) | An embedded suffix list goes stale; leaving it to Cloudflare accepts apexes that never work |
| The Cloudflare client bypasses `safe-fetch` | The URL is operator-configured vendor configuration, as for the Google client; `safe-fetch` would block the e2e fake on a private address (D602) | `createSafeJsonFetch` is GET-only and blocks the fake |
