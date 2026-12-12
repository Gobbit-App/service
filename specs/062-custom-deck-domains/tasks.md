---
description: "Tasks for 062-custom-deck-domains"
---

# Tasks: Custom deck domains

**Input**: Design documents from `/specs/062-custom-deck-domains/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/api.md](contracts/api.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below; the row is named in the task.

**Organization**: phases follow the plan's four PRs (plan, "PR split"), and within them the user stories. US1 (assign) is PR 1. PR 2 carries the shared host core (Phase 4), then US2 (strangers), US3 (members) and the session-ending half of US5; it ends with the `@smoke` journey. PR 3 is US4 (links follow the deck). PR 4 is US6 (install and offline) plus the white-label finish and close-out. US5's admin restore ships in PR 1 with the admin screen. The feature stays off in production until PR 4 (D612), so each PR is safe to deploy alone.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US6 (spec.md)
- **[Tier]**: `[unit]` `*.test.ts` next to code; `[int]` `*.int.test.ts` in `apps/api/test/` or `packages/db/test/` (Docker); `[e2e:smoke]` in `e2e/tests/smoke/`; `[e2e:full]` in `e2e/tests/full/` (E2E tier: smoke for one journey, full for the rest; plan Technical Context)
- **UI tasks** name their sibling from the plan's "UI reference" and end with the screenshot clause (constitution X); without screenshots the task is blocked, not done

## Rules for every task

- Nothing is ever built from the request's `Host`: deck-host URLs come from the stored hostname plus the scheme and port of `APP_URL` (D597, FR-008).
- Every new decision event goes through `decisionLogger.record` with ids or keyed hashes only; a hostname is never a metric label (D613, ADR-092).
- Every new route gets a class in `apps/api/src/access/route-scope.ts` in the same task that adds it (D599); `route-scope.test.ts` (T038) fails otherwise.
- Cloudflare is only ever reached through `apps/api/src/domains/cloudflare.ts`, and only for a `provider_id` this database created or recorded (D616). Tests never call Cloudflare; they use `fake-cloudflare` (T012) or a stubbed client.
- No real Cloudflare token in `.env.example`, the e2e overlay, fixtures or tests (D612).
- Log decisions the plan did not make, and deviations, in `specs/062-custom-deck-domains/implementation-notes.md`.

---

## Phase 1: Foundation (PR 1, blocks every later phase)

**Purpose**: schema, shared DTOs and limits, the dependency and the Cloudflare plumbing. No visible change.

- [ ] T001 Create `specs/062-custom-deck-domains/implementation-notes.md` with "Decisions" and "Deviations" headings
- [ ] T002 [P] Add metric rows for `gobbit_misdirected_requests_total` (counter, no labels), `gobbit_deck_domains` (gauge, `status`) and `gobbit_deck_domain_oldest_seconds` (gauge, `status` pending|failed) to `docs/design/metrics.md` before any metric code (CLAUDE.md Metrics; contracts/api.md Metrics)
- [ ] T003 [P] [int] Write `packages/db/test/deck-domains.int.test.ts` first (failing): migration up/down round trip; `deck_domains.deck_id` **unique**; `hostname` **unique** with CHECK `hostname = lower(hostname)`; `status` default `pending`; `provider_id` text not null; deleting the deck cascades the row; deleting a `deck_domains` row cascades `sessions`, `magic_links` and `push_subscriptions` with that `domain_id`; CHECK `magic_links_handoff_domain` (`purpose <> 'handoff' or domain_id is not null`) refuses a `handoff` row without a domain; `deck_domain_changes.reason` CHECK in (`assigned`, `activated`, `failed`, `restored`, `removed`, `deck_deleted`); `sessions_ended`, `links_expired`, `invite_links_revoked` default 0; the down file refuses while any `deck_domains` row exists (data-model.md)
- [ ] T004 Drizzle schema: new `packages/db/src/schema/deck-domains.ts` (`deck_domain_status` enum `pending | active | failed`; columns per data-model.md `deck_domains`, `assigned_by` FK `users` on delete set null, `checked_at` null, `status_changed_at` not null default now) and `packages/db/src/schema/deck-domain-changes.ts` (columns per data-model.md `deck_domain_changes`; `deck_id` FK on delete set null; `domain_id` with no FK; `actor_id` FK `users` on delete set null; append-only); add nullable `domain_id` (FK `deck_domains` on delete cascade, indexed) to `packages/db/src/schema/sessions.ts`, `packages/db/src/schema/magic-links.ts` (+ the `magic_links_handoff_domain` CHECK) and `packages/db/src/schema/push-subscriptions.ts`; add `handoff` to `magic_link_purpose`; export from `packages/db/src/schema/index.ts`; update `packages/db/src/schema/enums.test.ts` if it lists enum values
- [ ] T005 `pnpm db:generate` → `packages/db/migrations/0041_custom_deck_domains.sql` (wire the existing `updated_at` trigger to `deck_domains`), plus a hand-written `packages/db/migrations/down/0041_custom_deck_domains.down.sql` that raises if any `deck_domains` row exists, drops the columns and tables, and recreates `magic_link_purpose` without `handoff` (plan Rollout), so T003 passes
- [ ] T006 [P] [int] Extend `apps/api/test/personal-data.int.test.ts` expectations if needed and classify `deck_domains` (`assigned_by` = person id, unlinks on erase) and `deck_domain_changes` (`actor_id` = person id, unlinks; hostname = public DNS, not personal) in `apps/api/src/privacy/personal-data.ts`, so the existing unclassified-table test passes (traceability: "Every new table classified")
- [ ] T007 [P] [unit] `packages/shared/src/deck-domain.test.ts`: `deckDomainSchema` (`{ hostname, status, url? }`, `url` only when active); admin assign body `{ deckId: uuid, hostname: string }`; `AdminDomain` shape and the admin list `{ configured, cnameTarget, domains }`; the refusal reasons `personal_deck | apex | invalid_hostname | main_domain | hostname_taken | deck_has_domain | deck_not_found | not_configured | provider_error`; restore refusals `not_ready | not_failed | provider_error`; the `account-action` problem carries `mainUrl` (contracts/api.md)
- [ ] T008 [P] `packages/shared/src/deck-domain.ts` with the schemas of T007 and a subpath export in `packages/shared/package.json` (the web imports values); add `domain: deckDomainSchema.nullable()` to the deck DTO and `host: { deckId, slug, name, language, mainUrl } | null` to the config DTO in their existing `packages/shared/src/` modules
- [ ] T009 [P] Add `HANDOFF_TTL_MS = 60_000`, `DOMAIN_CHECK_PENDING_CRON` (every 10 minutes), `DOMAIN_CHECK_ACTIVE_CRON` (hourly) and `DOMAIN_SWEEP_CRON` (daily) to `packages/shared/src/limits.ts`, with a case in `packages/shared/src/limits.test.ts` (plan Limits)
- [ ] T010 Add `CLOUDFLARE_API_TOKEN` (secret, optional), `CLOUDFLARE_ZONE_ID` (optional) and `CLOUDFLARE_API_URL` (optional, default `https://api.cloudflare.com/client/v4`) to `apps/api/src/env.ts` with a test case in its existing env test; add them to `README.md` (env table: one zone and one token per environment, never shared or copied, D616), `infra/docker-compose.yml` (api and worker, empty defaults), `.env.example` (commented, no value) and a `CHANGELOG.md` entry (optional, not a deploy blocker) (plan Env vars, approved 2026-12-12)
- [ ] T011 [P] Add `tldts` as a direct dependency of `apps/api` (`pnpm --filter @gobbit/api add tldts`; already in the lockfile through jsdom, D611); note it in implementation-notes.md
- [ ] T012 [P] `e2e/fake-cloudflare/server.mjs` (+ `e2e/fake-cloudflare/server.test.ts`), styled after `e2e/fake-google/server.mjs`: the five endpoints of D602 (`POST/GET/PATCH/DELETE /zones/{zone}/custom_hostnames[/{id}]`, `GET …/custom_hostnames?hostname=`, `GET …/custom_hostnames/fallback_origin`), Cloudflare's `{ success, result, errors }` envelope, a test-only control endpoint to set a hostname's `status`/`ssl.status` (`pending`, `active`, `moved`, 404, 5xx), a fresh id on re-create after a delete, and a hostname turned active on its next GET by default; add the service and `CLOUDFLARE_API_URL: http://fake-cloudflare:<port>`, `CLOUDFLARE_ZONE_ID`, a dummy `CLOUDFLARE_API_TOKEN` to `infra/docker-compose.e2e.yml` (sibling `fake-google`)

**Checkpoint**: schema migrated, DTOs and limits in place; nothing calls them yet.

---

## Phase 2: User Story 1 — Assign a domain to a deck (Priority: P1) 🎯 MVP (PR 1)

**Goal**: a platform admin assigns, checks and removes a subdomain for a shared or communal deck; it turns active on its own once the CNAME exists; owners see it read-only.

**Independent test** (demo 1, J3): with `fake-cloudflare`, assign `recipes.localhost` to a shared deck as an admin, read the CNAME target, press "Check now" and see "active"; a non-admin gets 404; a personal deck, an apex, a taken name and a name under the main domain are refused with their reasons. Any non-main host still answers 421 in this PR.

### Tests for User Story 1 (write first, failing)

- [ ] T013 [P] [US1] [unit] `apps/api/src/domains/hostname.test.ts`: refuses an apex using public suffixes (`ourcommunity.co.uk` apex, `info.ourcommunity.org` accepted), the main host and anything under it, IP literals, non-LDH labels, more than 253 characters; normalises to lowercase without a trailing dot (D611; traceability FR-002)
- [ ] T014 [P] [US1] [unit] `apps/api/src/domains/cloudflare.test.ts` (stubbed `fetch`): the five calls send the bearer and zone, time out, and map non-2xx, network errors and envelope `success: false` to a `provider_error` result without retrying; `getFallbackOrigin` returns the hostname (D602)
- [ ] T015 [P] [US1] [unit] `apps/api/src/services/domains.service.test.ts` status rule over every Cloudflare state: pending → active only when `status = active` and `ssl.status = active`; active → failed on `moved`, `deleted`, `blocked` or a 404 for the id; a network error, timeout or 5xx changes nothing and logs `domain.check` `error`; **failed + an active pair stays failed** (D603, D615; traceability FR-003, D603, FR-021 restore row)
- [ ] T016 [P] [US1] [int] `apps/api/test/admin-domains.int.test.ts`: non-admin → 404 on every `/admin/domains*` route; assign 201 `pending` with `cnameTarget` from the fake's fallback origin; refusals 422 with each `reason` (`personal_deck`, `apex`, `invalid_hostname`, `main_domain`, `hostname_taken`, `deck_has_domain`, `deck_not_found`, `not_configured` without the env vars, `provider_error` when the fake answers 5xx) and a `domain.assign` `refused` event each; `GET` lists rows with `configured: false` when unconfigured; `check` 200 with the new status and 200 unchanged on a fake 5xx; `DELETE` 204 writes `removed` with the actor and deletes the hostname in the fake after commit; every change writes one `deck_domain_changes` row with `provider_id` (traceability FR-001, FR-002; Accountability "Domain assigned or refused", "Domain removed")
- [ ] T017 [P] [US1] [int] `apps/api/test/domain-check.int.test.ts` against `fake-cloudflare` (or a stub of the client): the pending run activates a hostname the fake reports active; the active run fails one reported `moved` and leaves one on a 5xx; failed rows are not polled; the sweep deletes a zone hostname whose id is in `deck_domain_changes.provider_id` and in no `deck_domains` row, and **leaves a hostname with an unknown id** logging `domain.sweep` `skipped` (`unknown_provider_id`); gauges `gobbit_deck_domains{status}` and `gobbit_deck_domain_oldest_seconds{status}` are set (traceability FR-003, FR-025; Accountability "Status check", "Orphan hostname")
- [ ] T018 [P] [US1] [unit] `apps/web/src/admin/DomainsScreen.test.tsx`: lists rows with deck, hostname, status and the CNAME instruction; "not configured" state; the assign form shows the refusal reason inline; "Check now" and "Remove" call their routes
- [ ] T019 [P] [US1] [unit] `apps/web/src/deck-admin/DomainSection.test.tsx`: owners see hostname and status read-only; no section when `deck.domain` is null (traceability FR-004)
- [ ] T020 [P] [US1] [int] `apps/api/test/host-resolve.int.test.ts` (PR 1 part): `<main host>:443` and uppercase → served as today; any other host (`x.<main>`, `<main>.evil.test`, trailing junk, an IP, and an assigned domain of any status) → 421 plain text and `gobbit_misdirected_requests_total` +1; `X-Forwarded-Host: <main>` with `Host: evil.example` → 421; a hostile `Host` value appears in no response body or header; `GET /health` answers on any host (traceability D597, FR-008; plan PR split, PR 1)

### Implementation for User Story 1

- [ ] T021 [P] [US1] `apps/api/src/domains/hostname.ts`: `validateHostname(input, mainHost)` with `tldts` per D611, so T013 passes
- [ ] T022 [P] [US1] `apps/api/src/domains/cloudflare.ts`: plain `fetch` to `CLOUDFLARE_API_URL` with a timeout, styled after `apps/api/src/google/client.ts`; `create`, `get`, `patch`, `delete`, `list`, `getFallbackOrigin`; `null` client when the token or zone is unset (D602, D612), so T014 passes
- [ ] T023 [US1] Repositories `apps/api/src/repositories/deck-domains.repo.ts` (insert, find by id, by deck, by hostname, list with deck, list by status, update status + `status_changed_at` + `checked_at`, delete) and `apps/api/src/repositories/deck-domain-changes.repo.ts` (insert; `recordedProviderIds()`), sibling `deck-owner-changes.repo.ts`
- [ ] T024 [US1] `apps/api/src/services/domains.service.ts` + `apps/api/src/services/domains.events.ts`: `assign` (validate, refuse with reason, Cloudflare create, row `pending` + audit `assigned` in one transaction; Cloudflare refusal → `provider_error`, nothing stored), `check(domainId)` and `checkDue(status)` (the T015 rule; status changes write audit `activated`/`failed` in the same transaction; `domain.check` `changed|unchanged|error`), `remove` (delete row + audit `removed` with actor in one transaction, Cloudflare delete after commit), `sweep` (list the zone; delete only ids in `recordedProviderIds()` with no row; `domain.sweep` `deleted|skipped`) and `cnameTarget()`; wire in `apps/api/src/services/index.ts`, so T015 passes (D603, D616)
- [ ] T025 [US1] `apps/api/src/routes/admin-domains.ts` (`GET /admin/domains`, `POST /admin/domains`, `POST /admin/domains/{id}/check`, `DELETE /admin/domains/{id}`) with OpenAPI definitions, sibling `routes/admin-decks.ts`, behind the existing `/admin/*` guard; register in `apps/api/src/app.ts`, so T016 passes
- [ ] T026 [US1] `apps/api/src/jobs/domain-check.ts` (pending run, active run, daily sweep; sets the two gauges), queue names in `apps/api/src/jobs/queues.ts`, schedules from the T009 crons in `apps/api/src/jobs/ensure-queues.ts` (+ its test), wired in `apps/api/src/worker.ts`; gauges registered through `apps/api/src/metrics/catalogue.ts`; does nothing when the client is null, so T017 passes
- [ ] T027 [US1] `apps/api/src/middleware/host-resolve.ts` (PR 1 part): normalise `Host` only (lowercase, drop the port and one trailing dot, LDH check), exact match against the `APP_URL` host → `{ kind: 'main' }` on the context, anything else → 421 plain text + `gobbit_misdirected_requests_total` (registered in `apps/api/src/metrics/catalogue.ts`); `/health` bypass; registered **first** in `apps/api/src/app.ts`, before `cors` and `csrf`; so T020 passes (D597)
- [ ] T028 [US1] `DeckDto.domain` (`{ hostname, status, url? }`, `url` only while active, built from the stored hostname) in the deck DTO mapper (`toDeckDto` in `apps/api/src/lib/`), read in the existing deck queries without an extra query per deck
- [ ] T029 [US1] `pnpm api:openapi` (regenerate `@gobbit/api-client`)
- [ ] T030 [US1] Web admin screen: `apps/web/src/admin/DomainsScreen.tsx`, `apps/web/src/admin/domains-queries.ts`, route `apps/web/src/routes/admin.domains.tsx` (lazy route chunk, 404 view for non-admins like `routes/admin.decks.tsx`), and a link from the place the other admin screens are linked; English only; sibling: `admin/WaitingDecksScreen.tsx` (list rows, one form, inline refusal); so T018 passes; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `WaitingDecksScreen`
- [ ] T031 [US1] `apps/web/src/deck-admin/DomainSection.tsx` in the deck settings screen, read-only hostname and status; sibling: `deck-admin/OwnershipSection.tsx`; so T019 passes; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `OwnershipSection`

**Checkpoint**: domains can be assigned, checked and removed; every non-main host answers 421, so nothing serves them yet.

---

## Phase 3: User Story 5 (part 1) — Admin restore (Priority: P2) (PR 1)

**Goal**: only a platform admin turns a failed domain active again (D615).

**Independent test**: with the fake reporting `moved`, "Check now" fails the domain; with the fake reporting active again, "Check now" leaves it failed and "Restore" turns it active with an audit row naming the admin; after the fake deleted the hostname, "Restore" re-creates it with a new `provider_id`.

- [ ] T032 [P] [US5] [unit] Extend `apps/web/src/admin/DomainsScreen.test.tsx`: a failed row shows "Restore", which calls the restore route and shows a 409 reason inline; other rows show no "Restore"
- [ ] T033 [US5] [int] Extend `apps/api/test/admin-domains.int.test.ts`: restore on a failed domain with the fake active → 200 `active`, audit `restored` with the admin as `actor_id`; fake still pending → 409 `not_ready`, status `failed`; a non-failed domain → 409 `not_failed`; fake 5xx → 409 `provider_error`; fake 404 → re-created, new `provider_id` stored and recorded in the audit row; non-admin 404; every attempt logs `domain.restore` (traceability FR-021 restore row; Accountability "Restore requested")
- [ ] T034 [US5] `domains.service.restore` (PATCH, or create on 404 storing the new `provider_id`; activates only on the active pair; nothing revived) and `POST /admin/domains/{id}/restore` in `apps/api/src/routes/admin-domains.ts`; "Restore" button on failed rows in `apps/web/src/admin/DomainsScreen.tsx` with the 409 reason inline; `pnpm api:openapi`; so T033 and T032 pass; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `WaitingDecksScreen`

**Checkpoint (PR 1 done)**: the admin side works end to end against the fake.

---

## Phase 4: Host core (PR 2, blocks US2, US3 and US5 part 2)

**Purpose**: resolve the host first, bind sessions to it, the `__Host-` cookie, CSRF per host, every route classified, the scope check in `authorize()`, and the routing in front of the API and SPA.

### Tests (write first, failing)

- [ ] T035 [P] [int] Extend `apps/api/test/host-resolve.int.test.ts` (PR 2 part): an unassigned host still → 421; `X-Forwarded-Host: <deck host>` with `Host: evil.example` → 421; an active domain on a live deck → deck; a failed domain or an offline deck (060) → 503 "not connected" in the deck's language, `Cache-Control: no-store`, no deck content; `GET /host` answers 200 with `X-Gobbit-Host: main|deck` or the 421/503; `/api/auth/google/*`, `/webhooks/*`, `/welcome` → 404 on a deck host (`main-only`) (traceability D597, FR-008, FR-020)
- [ ] T036 [P] [int] `apps/api/test/auth-domain.int.test.ts` (cookie part): on a deck host the session cookie is `__Host-gobbit_session` (Secure, `Path=/`, no `Domain`, whatever `COOKIE_DOMAIN` says) and a plain `gobbit_session` is ignored; a main session used on a deck host, a scoped session used on main or another deck host → no session and `session.scope` `wrong_host` (traceability D598; FR-009 second half)
- [ ] T037 [P] [int] `apps/api/test/csrf.domain.int.test.ts`: form POST on a deck host with a valid scoped cookie and `Origin: https://sibling.<community domain>` → 403; `Sec-Fetch-Site: same-site` with no `Origin` → 403; a deck origin POSTing to main and the main origin POSTing to a deck host → 403; the deck origin itself → passes; an `Authorization` header plus a cookie → the bearer is used, never the cookie; each refusal records the existing `csrfRejected` outcome `refused` with requestId and the host kind (`main` | `deck`) (traceability D614; Accountability "Form POST refused by CSRF")
- [ ] T038 [P] [unit] `apps/api/src/access/route-scope.test.ts`: every route in `app.routes` (method + pattern) has exactly one class from `deck | scoped-ok | account | admin | anon | auth | main-only`; the D599 table's non-deck routes have the class listed there (traceability FR-010/SC-002, unit part)
- [ ] T039 [P] [int] `apps/api/test/scoped-session.int.test.ts` (class part): with a scoped session, one request per route class: a `deck` route on its deck → allowed, on another deck or the personal deck → 404 `session.scope` `other_deck`; every `account` and `admin` route in D599 → 403 `account-action` problem with `mainUrl` and `session.scope` `account_action` (traceability FR-010/SC-002; Accountability "Scoped or main session refused")
- [ ] T040 [P] [int] `apps/api/test/main-domain-refusal.int.test.ts` (refusal part): a main-domain session on a `deck` route of a deck with an active domain → 404 `session.scope` `deck_on_domain`; still allowed for that deck: `/admin/*`, `/me/export*`, `/me/deletion*`, `POST /ingest` with an `ing_` token; a deck with a pending or failed domain works as today (traceability FR-015 refusal part)
- [ ] T041 [P] [unit] `apps/web/src/app/host.test.ts`: with `config.host` set, the router rewrite reads `/x` as `/d/<slug>/x` and writes `/d/<slug>/x` back as `/x`; `/i/<id>` and `/sign-in` pass through; account destinations (Settings, Profile, "Open my deck", admin, other decks) become document links to `mainUrl`; with `config.host` null nothing changes (traceability FR-011)

### Implementation

- [ ] T042 Extend `apps/api/src/middleware/host-resolve.ts` (from T027): for a non-main host, one indexed `deck_domains` lookup for non-main hosts (no cache), live-deck check with the same predicate `public-deck.service` uses (060 offline); sets `ResolvedHost` (`{ kind: 'main' } | { kind: 'deck'; domainId; deckId; slug; hostname; origin }`) on the context; 421 for no match; 503 "not connected" page (copy `Record<Language, …>` in the deck language, sibling: the API's `/auth/error` page); `main-only` paths 404 on a deck host; `GET /host` handler (outside OpenAPI, `anon`, behind the anonymous per-IP limiter)(D597, D606), so T035 passes
- [ ] T043 `apps/api/src/access/route-scope.ts`: the class map for every route (D599 table), exported for `authorize()` and session-auth, so T038 passes
- [ ] T044 Session binding: `findActiveByTokenHash` in `apps/api/src/repositories/sessions.repo.ts` returns `domain_id` and the domain's `deck_id` (left join, one query); `apps/api/src/middleware/session-auth.ts` treats a session whose `domain_id` differs from the resolved host as no session (`session.scope` `wrong_host`), reads only `__Host-gobbit_session` on a deck host, and sets `CurrentUser.scope: { deckId, domainId } | null` (`apps/api/src/types.ts`); `apps/api/src/lib/cookies.ts` sets and clears `__Host-gobbit_session` (Secure, `Path=/`, no `Domain`) on a deck host and `gobbit_session` as today on main, so T036 passes (D598)
- [ ] T045 `apps/api/src/middleware/csrf.ts`: origin as a function of the resolved host (deck host → exactly its origin; main → `csrfOrigins(CORS_ORIGINS, API_URL)`, never a deck origin); the `Sec-Fetch-Site` path passes only `same-origin`; keep the `Authorization` skip; add the host kind to the existing `csrfRejected` record (plan Accountability), so T037 passes (D614)
- [ ] T046 `apps/api/src/access/authorize.ts`: read the deck's active domain in the same membership lookup; scoped session + `scope.deckId ≠ deck.id` → 404 `other_deck`; main session + deck with an active domain → 404 `deck_on_domain` (exempt: platform admin routes, `ing_` tokens, export, account deletion, worker jobs); `account`/`admin` routes refuse a scoped session with the 403 `account-action` problem carrying `mainUrl` (one middleware reading `route-scope.ts`); `session.scope` events; so T039 and T040 pass (D599, FR-015)
- [ ] T047 [P] `GET /config` in `apps/api/src/routes/config.ts` gains `host: { deckId, slug, name, language, mainUrl } | null` computed per request from `ResolvedHost` (the rest stays cached; D605); test case in `apps/api/src/routes/config.test.ts`; `pnpm api:openapi`
- [ ] T048 [P] `apps/web/Caddyfile`: `forward_auth` to the API's `/host` for HTML navigations (root, SPA fallback, `/manifest.webmanifest`), returning its 421/503 as is; cookie matchers (`@landing` and siblings) match `gobbit_session` or `__Host-gobbit_session`; on a deck host without a cookie, `/`, `/c/*`, `/i/*`, `/search` and `/s/*` go to the API's public pages; `/sign-in`, `/share` and requests with a cookie get the SPA; hashed assets unchecked; `infra/docker-compose.yml`: a second, lower-priority Traefik router on `web` matching any host, no certificate resolver (D606)
- [ ] T049 [P] `apps/web/src/app/host.ts`: read `config.host`; the TanStack `rewrite` in `apps/web/src/app/router.ts`; `mainUrl(path)` for account destinations, so T041 passes (D605)

**Checkpoint**: a deck host resolves and every request on it carries a scoped or no session; refusals hold.

---

## Phase 5: User Story 2 — A stranger on the deck's domain (Priority: P1) (PR 2)

**Goal**: strangers see the deck's public pages at the host's root, with no prefix; nothing else in Gobbit is reachable there.

**Independent test** (demo 2, J4): with an active domain on a public communal deck, `/`, `/c/<category>`, `/i/<id>` and `/search` show this deck's public content; another deck's slug, `/d/me` and another deck's card are 404; a shared (not public) deck's root shows the deck's sign-in screen; an unassigned host is 421.

- [ ] T050 [P] [US2] [int] Extend `apps/api/test/host-resolve.int.test.ts`: on a deck host `/`, `/c/<slug>`, `/i/<id>`, `/search` render the deck's public pages in the deck's language with host paths (no `/p/<slug>`); `/api/public/<other slug>`, `/p/<other slug>`, `/s/<card of another deck>` and `/invites/preview` for another deck → 404 with the member 404 body; a non-public deck's `/` → 302 to `/sign-in`; public search is this deck only with the same per-IP and anonymous budgets (traceability FR-006/FR-007, "Another deck is never reachable")
- [ ] T051 [US2] Host mode for public pages: `publicPath`/`publicUrl` in `apps/api/src/public/public-url.ts` take an origin object `{ url, deckHost: boolean }` (deck host → no `/p/<slug>` prefix; test in `public-url.test.ts`); `apps/api/src/routes/public-pages.ts` serves `/`, `/c/:category`, `/i/:id`, `/search` for the resolved deck on a deck host through `public-deck.service` with `role = null` (no new read path); `/public/{slug}*`, `/p/*`, `/s/*` and `/invites/preview` answer only for the host's deck; the page-cache key in `apps/api/src/public/page-cache.ts` includes the host (+ test); so T050 passes (D607)
- [ ] T052 [US2] [e2e:full] `e2e/tests/full/custom-domain-hosts.spec.ts`: unknown host → 421 page; the stranger root, a category and a card on `recipes.localhost`; another deck's slug → not found; a failed domain → "not connected" page with no deck content (plan E2E Full: "unknown host 421, and not connected")

**Checkpoint**: strangers are served on the deck host.

---

## Phase 6: User Story 3 — A member on the deck's domain (Priority: P1) (PR 2)

**Goal**: members sign in on the deck host or arrive by hand-off; the scoped session does every deck action and nothing account-wide; account actions lead to the main domain.

**Independent test** (demo 3, J5, H10): ask for a sign-in link on the custom host; the mail names it; add a card as an editor; the deck list holds one deck; profile, export and sign-out-everywhere are refused with "Continue on the main site"; no Google button; the main-domain session still works; from the main app the deck opens on its host, signed in.

### Tests (write first, failing)

- [ ] T053 [P] [US3] [int] Extend `apps/api/test/auth-domain.int.test.ts`: `POST /auth/magic-link` on a deck host stores `domain_id` and mails `<deck origin>/api/auth/callback?token=…` with the deck-language copy; consume on that host → session with `domain_id`, 303 to a **relative** `Location`; the same link on main or another host → refused `wrong_host` (`auth.consume`), that host's sign-in screen; a main link opened on a deck host → refused; `next=//evil.test` and absolute URLs → `/`; Google start/callback 404 on a deck host; an unknown address in waitlist mode joins the waitlist and its confirm mail names the main domain in English; a person first registered on a deck host is the same account on main (traceability FR-009, FR-011, FR-012, FR-013, D600)
- [ ] T054 [P] [US3] [int] `apps/api/test/handoff.int.test.ts`: `POST /decks/{id}/handoff` from a main session of a member, domain active → `{ url }` on the deck host, `magic_links` purpose `handoff` with the domain and a 60 s expiry; consumed on the deck host → scoped session, then a second use → `used`; after 60 s → `expired`; a tampered token → `invalid`; consumed on main or another host → `wrong_host`; member removed before consume → `not_member`; from a scoped session → 403 `account-action`; non-member or domain not active → 404; each outcome logs `auth.handoff` (traceability FR-024; Accountability "Hand-off")
- [ ] T055 [P] [US3] [int] Extend `apps/api/test/scoped-session.int.test.ts`, one test per `scoped-ok` route asking for another deck's resource → 404 `other_deck`, plus the narrowing: `GET /me` → `decks: [this deck]`, `isPlatformAdmin: false`, no `location`; `GET /decks` → `[this deck]`; `GET /me/pending` → this deck's items only; `/me/push-subscriptions*` list, delete and test only subscriptions with this `domain_id`, and a new one stores it; `POST /members/lookup` previews an email only for mates in this deck; `GET /shares/{id}`, `POST /shares/{id}/retry`, session `POST /ingest`, `GET /ingest/{id}` → this deck only; `GET /invites/preview`, `POST /invite-links/accept` → an invite to this deck only; `PUT /me/analytics-consent` allowed; `POST /auth/logout` ends the session with `Clear-Site-Data: "cache", "storage"`; every deck action of each role works on its deck (FR-010 list) (traceability FR-010/SC-002, scoped-ok part)
- [ ] T056 [P] [US3] [unit] `apps/web/src/ui/SignInForm.test.tsx`: no Google button when `config.host` is set; deck-language copy (traceability FR-012)
- [ ] T057 [P] [US3] [unit] `apps/web/src/app/ContinueOnMain.test.tsx`: an `account-action` problem renders one message and one primary document link to `mainUrl` in the deck's language; `apps/web/src/deck-header/switcher-actions.test.ts`: a deck with `domain.url` opens through the hand-off, and on a deck host the switcher lists only this deck

### Implementation

- [ ] T058 [US3] `apps/api/src/services/auth.service.ts` + `apps/api/src/repositories/magic-links.repo.ts`: magic links asked on a deck host store `domain_id` and build their URL from the deck origin; `consume` refuses a `domain_id` different from the resolved host (`wrong_host`) and creates the session with that `domain_id`; `apps/api/src/lib/auth-redirect.ts` `callbackSuccessLocation`/`callbackFailureLocation` answer a relative `Location` (+ `auth-redirect.test.ts`); the registration gate and waitlist mails unchanged (main domain, English); so T053 passes (D600, FR-013)
- [ ] T059 [US3] Hand-off: `POST /decks/{id}/handoff` in `apps/api/src/routes/decks.ts` (class `account`; body `{ next?: string }` validated by `safeNextPath`) → `auth.service.createHandoff` (member check, active domain, purpose `handoff`, `HANDOFF_TTL_MS`); consume re-checks membership (`not_member`); `auth.handoff` events in `apps/api/src/services/auth.events.ts`; `pnpm api:openapi`; so T054 passes (D601)
- [ ] T060 [US3] Narrow every `scoped-ok` route to `user.scope` where its service reads it: `GET /me` (`apps/api/src/routes/me.ts` + its service: decks, `isPlatformAdmin`, no `location`), `GET /decks` (`decks.service`), `GET /me/pending` (`pending.service`), push subscriptions (`push-subscriptions.repo` filter and insert by `domain_id`), `POST /members/lookup` (`routes/members.ts`), shares (`shares.service`), session ingest and `GET /ingest/{id}` (`ingest.service`), invites (`invite-links.service`, invite preview); `POST /auth/logout` adds `Clear-Site-Data: "cache", "storage"` on a deck host (`routes/auth.ts`); so T055 passes (D599)
- [ ] T061 [US3] Web sign-in on a deck host: `apps/web/src/routes/sign-in.tsx` + `apps/web/src/ui/SignInForm.tsx` hide Google and take the deck-language `copy` prop when `config.host` is set; sibling: `routes/sign-in.tsx` + `SignInForm` with the 054 `copy` prop; so T056 passes; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the main-domain sign-in screen
- [ ] T062 [US3] Web continue-on-main: `apps/web/src/app/ContinueOnMain.tsx` (+ `continue-on-main-copy.ts`, `Record<Language, …>`), shown for the `account-action` problem and for account destinations on a deck host; sibling: `invites/JoinScreen.tsx` (one message, one primary button, a document link); so T057 passes; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `JoinScreen`
- [ ] T063 [US3] Web deck list and switcher: a deck with `domain.url` renders as a link that calls the hand-off and navigates to its `url` (`apps/web/src/deck-header/switcher-actions.ts` and the deck list); on a deck host only this deck is listed; `/d/<slug>` of such a deck on main navigates through the hand-off (FR-015, US4-3); sibling: the existing deck switcher row; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the switcher today
- [ ] T064 [US3] [e2e:smoke] `e2e/tests/smoke/custom-domain.spec.ts`: an admin assigns `recipes.localhost`, the fake turns it active; a stranger sees the public root there; a member signs in by mail on that host (the `__Host-` cookie is set and used over `http://recipes.localhost`, D598); the session lists one deck; an account action shows "Continue on the main site" (plan E2E Smoke; traceability D598 @smoke, FR-006, FR-009, FR-010)
- [ ] T065 [P] [US3] [e2e:full] `e2e/tests/full/custom-domain-handoff.spec.ts`: from the main app the deck opens on its host signed in; a reused hand-off URL shows the sign-in screen; the main session still works after acting on the deck host (traceability FR-024)
- [ ] T066 [P] [US3] [e2e:full] `e2e/tests/full/custom-domain-waitlist.spec.ts`: an unknown address on the deck host joins the waitlist with deck-language copy; the confirm mail's link names the main domain (traceability FR-013)

**Checkpoint**: members work on the deck host, scoped.

---

## Phase 7: User Story 5 (part 2) — Removal and dangling DNS (Priority: P2) (PR 2)

**Goal**: removal or failure ends every session, unused sign-in link and exposed invite link at once; deck lifecycle follows 060.

**Independent test** (demo 6, J8): with a member signed in on the deck host and an invite link made while active, make the fake report `moved` and check: the session, a mailed unused link and the invite link fail on both hosts; the host shows "not connected"; Restore does not bring them back. Remove the domain: the host answers 421.

- [ ] T067 [P] [US5] [int] `apps/api/test/domain-sessions.int.test.ts`: failure in the check transaction revokes the domain's sessions, sets `expires_at = now()` on its unconsumed magic links (sign-in, typed invite mail, hand-off) and revokes the deck's open `deck_invite_links` created at or after the last activation (`revoked_by` null), leaving older ones; counts land in `deck_domain_changes.sessions_ended`, `links_expired`, `invite_links_revoked` and `domain.sessions_ended`; the same on removal (rows cascade, invite links revoked); after an admin restore none comes back; the invite link fails on both hosts (traceability FR-005/FR-021/SC-003; Accountability "Sessions, links and invite links ended")
- [ ] T068 [P] [US5] [int] `apps/api/test/domain-lifecycle.int.test.ts`: deleting a deck removes its domain in the same transaction (audit `deck_deleted`, sessions cascade, Cloudflare delete after commit, the sweep catches a missed one); erase cascades and the sweep deletes the hostname; an offline deck (060) → 503 on its host, row unchanged; hand-over and waiting for an owner leave the domain as is (traceability FR-022)
- [ ] T069 [US5] `domains.service`: the failure and removal paths revoke sessions, expire magic links and revoke invite links in the status-change transaction with counts (bulk statements in `sessions.repo`, `magic-links.repo` and `invite-links.repo`), so T067 passes (D598)
- [ ] T070 [US5] Deck delete calls `domains.service.removeForDeck` inside the soft-delete transaction (`decks.service`), so T068 passes (D604)
- [ ] T071 [US5] [e2e:full] `e2e/tests/full/custom-domain-lifecycle.spec.ts`: fake → `moved`, "Check now": the member's session on the host ends, the host shows "not connected", an invite link made while active fails; fake → active, "Check now" leaves it failed, "Restore" turns it active and the member must sign in again; remove: the host answers 421 (traceability FR-005/FR-021 @full)

**Checkpoint (PR 2 done)**: `@smoke` passes; the deck host is safe to serve.

---

## Phase 8: User Story 4 — Links follow the deck (Priority: P2) (PR 3)

**Goal**: while the domain is active every link for the deck names it; old main-domain links redirect; push follows the domain.

**Independent test** (demo 4, J6): share a card from either host; the URL and its preview name the custom host; an old `/p/<slug>/i/<id>` answers 301 and `/s/<id>` 302 to the host; an invite mail and an invite link name the host; the main sitemap no longer lists the deck.

- [ ] T072 [P] [US4] [int] `apps/api/test/deck-origin.int.test.ts`: with the domain active, share URLs and previews (canonical, `og:url`, `og:site_name` = deck name), public page links, invite mails and invite links, deck sign-in mails, reminder and event notification links and mails, and sitemap entries all name the custom host; pending or failed → the main domain (traceability FR-014/SC-005)
- [ ] T073 [P] [US4] [int] Extend `apps/api/test/main-domain-refusal.int.test.ts`: on main, `/p/<slug>…` for a deck with an active domain → 301 with `Cache-Control: private, max-age=86400` to the same page on the host (no slug prefix); `/s/<id>` and `/s/invite?t=` → 302 `Cache-Control: no-store`; pending or failed → as today (traceability FR-015 redirects)
- [ ] T074 [P] [US4] [int] Extend `apps/api/test/public-pages.int.test.ts`: the main sitemap skips a deck with an active domain; the deck host's `/sitemap.xml` and `/robots.txt` list only its deck (traceability FR-016)
- [ ] T075 [P] [US4] [int] `apps/api/test/notify.domain.int.test.ts`: a deck's notification goes only to subscriptions whose `domain_id` equals its active domain, or null when it has none; main-app subscriptions stop getting it while active (traceability FR-023)
- [ ] T076 [US4] `apps/api/src/domains/deck-origin.ts`: `deckOrigin(deckId)` → the active host's origin object or the main one; replace the `APP_URL`/`API_URL` deck-link origins in `apps/api/src/share/wiring.ts`, `apps/api/src/services/index.ts` (4), `apps/api/src/worker.ts`, `apps/api/src/push/push-wiring.ts` and the notify message builders (`notify.message.ts`, `notify.outgoing.ts`); `og:site_name`/title use the deck name on a deck host (`share/render.ts`, `public/seo.ts`); grep for remaining `APP_URL` in deck-link code and log any left on purpose in implementation-notes.md; so T072 passes (D607)
- [ ] T077 [US4] Main-domain redirects in `apps/api/src/routes/public-pages.ts` and `apps/api/src/routes/share.ts` (301 with the 1-day private cache; 302 no-store for `/s/<id>` and `/s/invite`); sitemap per host in `apps/api/src/repositories/sitemap.repo.ts` / `public/seo.ts`; writes that change public content purge the host's cache key too (`purgeDeck`), so T073 and T074 pass (D607)
- [ ] T078 [US4] Notify filter: `notify.service` selects subscriptions by the deck's active `domain_id` (or null), so T075 passes (D609)
- [ ] T079 [US4] [e2e:full] `e2e/tests/full/custom-domain-redirects.spec.ts`: an old main-domain public page and share link reach the same page on the host in one redirect; an invite created on the host names it and accepting it signs in there; a main-domain session opening `/d/<slug>` lands on the host (traceability FR-015 @full)

**Checkpoint (PR 3 done)**: links converge on the custom host.

---

## Phase 9: User Story 6 — Install and offline on the deck's domain, plus white-label (Priority: P3) (PR 4)

**Goal**: the installed app carries the deck's name and opens offline on the last category; pages carry the deck's title and a "Powered by Gobbit" footer; privacy and take-down are reachable; analytics count the host as its own.

**Independent test** (demo 5, J7): install from the host on Android Chrome; the icon carries the deck's name; offline it opens on the last-viewed category.

- [ ] T080 [P] [US6] [int] `apps/api/test/manifest.int.test.ts`: `/manifest.webmanifest` on a deck host → `name`/`short_name` = deck name, `start_url` and `scope` `/`, `share_target` `/share`, Gobbit icons; on main → the static manifest unchanged (traceability FR-017)
- [ ] T081 [P] [US6] [unit] `apps/web/src/sw-routes.test.ts`: on a deck host navigations are network-first with the cached shell as the offline fallback; the main host keeps its strategy and `/p/` denylist (traceability FR-018/SC-007)
- [ ] T082 [P] [US6] [unit] `apps/api/src/public/analytics.test.ts` and a new `apps/api/src/public/layout.test.ts`: `data-domains` is the current deck host on a deck host; the layout footer has "Powered by Gobbit" (en and he) and the privacy and take-down links on a deck host; `apps/web/src/analytics/analytics.test.ts`: the SPA tracker uses the current host on a deck host (traceability FR-019)
- [ ] T083 [US6] `apps/api/src/routes/manifest.ts` (class `anon`; outside OpenAPI), registered in `apps/api/src/app.ts`; `apps/web/Caddyfile` routes `/manifest.webmanifest` on deck hosts to it (extend the T048 matcher), so T080 passes (D610)
- [ ] T084 [US6] `apps/web/src/sw.ts` + `apps/web/src/sw-routes.ts`: network-first navigations on a deck host, so T081 passes (D608)
- [ ] T085 [US6] White-label API pages: `apps/api/src/public/layout.ts` footer ("Powered by Gobbit" link to the main site, privacy and take-down links, `Record<Language, …>` copy) and `apps/api/src/public/analytics.ts` `data-domains` per host, so T082 passes (D610, FR-019)
- [ ] T086 [US6] White-label SPA: `document.title` from the deck on a deck host, the footer link in the existing footer link style, and the analytics host in `apps/web/src/analytics/analytics.ts`; sibling: the public pages footer in `public/layout.ts` and the SPA's existing footer link; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the main-domain deck screen
- [ ] T087 [US6] [e2e:full] `e2e/tests/full/custom-domain-install.spec.ts`: the deck host's manifest fields; with the service worker installed, `/` online without a cookie shows the public page, and offline the app opens on the last-viewed category (traceability FR-017, FR-018)

**Checkpoint**: white-label finish done.

---

## Phase 10: Close-out (PR 4)

- [ ] T088 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int`, `pnpm api:openapi` (no drift), `pnpm build:web && pnpm budget` (≤ 150 KB gzip initial)
- [ ] T089 `@smoke` passes in CI's `e2e` job; `pnpm test:e2e --grep @full` passes for `custom-domain-*.spec.ts`
- [ ] T090 [P] `docs/design/custom-domains.md` (new): host resolution, route classes and the D599 table, sessions and cookies, CSRF, hand-off, links, lifecycle, the deck-host surface review, the operator runbook (assign, check, restore after confirming with the community out of band, remove, `pnpm job:run domain-check`, Cloudflare zone setup, the tunnel catch-all ingress rule, one zone and token per environment, no environment under another's `COOKIE_DOMAIN`, no zone cache rule for `/api` or HTML, bearer/CLI limit) and the "Deviations from the plan" list from implementation-notes.md; operator steps also in `infra/README.md`
- [ ] T091 [P] `docs/adr.md`: ADR-095 (D597–D601, D603, D614–D616 and the residual risks); `docs/architecture.md`: one index row and at most two lines (stay < 250 lines)
- [ ] T092 [P] `CLAUDE.md` ground rule "Custom domains" (host resolved first, never trusted; sessions and links bound by `domain_id`; every route classified in `route-scope.ts`; `deckOrigin()` for every deck link; only an admin restores; per-environment zone and token); `README.md` setup and commands
- [ ] T093 `PLAN.md` Phase 12: link this spec; tick demos only once run on the deployed instance; `community-go-list.md`: J3–J9 and H10 tracking and progress log
- [ ] T094 Run the quickstart.md manual walkthrough (including the Android install check for SC-007) and record results in implementation-notes.md
- [ ] T095 `/speckit-converge` until it reports Converged, then `/ponytail:ponytail-review`

---

## Dependencies & Execution Order

- **Phase 1** blocks everything. **Phase 2 (US1)** needs Phase 1. **Phase 3 (US5 restore)** needs Phase 2.
- **Phase 4 (host core)** needs Phases 1–2 (a domain must exist to resolve) and blocks Phases 5–9.
- **Phases 5 (US2) and 6 (US3)** can run in parallel after Phase 4; T064 (`@smoke`) needs both. **Phase 7 (US5 part 2)** needs Phase 4, T058 (magic links with `domain_id`) and T059 (hand-off links, which T067 expires).
- **Phase 8 (US4)** needs Phases 4–6 (`publicUrl` host mode from T051, invites and sessions on the host).
- **Phase 9 (US6)** needs Phase 4 and T051; **Phase 10** last.
- Within a phase: tests first and failing; schema → repository → service → route → `api:openapi` → web.

### Parallel examples

- Phase 1: T002, T006, T007/T008, T009, T011, T012 together after T004–T005.
- Phase 2: tests T013–T020 together; then T021 and T022 together.
- Phase 4: tests T035–T041 together; then T047, T048, T049 together after T042–T046.
- Phase 8: tests T072–T075 together.

## Implementation strategy

- **MVP**: PR 1 + PR 2 (US1–US3). PR 1 (Phases 1–3) gives a working admin flow against the fake, with no serving; PR 2 (Phases 4–7) makes the deck host real and safe, ending with `@smoke`. Production gets the Cloudflare env vars only after PR 4 (D612).
- `@full` specs ship with the PR whose behaviour they cover (PR 2: hosts, hand-off, waitlist, lifecycle; PR 3: redirects; PR 4: install) rather than all in PR 4 as the plan's E2E list groups them, so each PR proves itself; the set is unchanged.
- One PR per phase group (plan "PR split"; small PRs per stream); each green on its own.

## Notes

- [P] = different files, no dependency on an unfinished task
- Commit per task or logical group (`feat(api): …`, `feat(web): …`, `test(e2e): …`)
- Avoid: building a URL from `Host`, a host cache, a second route tree, a Cloudflare SDK (plan Pruned)
