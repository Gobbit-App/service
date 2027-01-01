# Implementation Plan: PostHog analytics for both sites

**Branch**: `076-posthog-analytics` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 9 items 4 and 7, `community-go-list.md` I6

**Input**: Feature specification from `/specs/076-posthog-analytics/spec.md`

## Summary

Usage events go to one PostHog project in the EU instead of Umami. A small sender of our own (in the app and, mirrored, in `page.js`) builds each event with one pure filter and posts it to our own address. Caddy passes it on with every browser header removed. New: the deck on every event, visible time per screen and five feature events. The daily erasure first deletes the person at PostHog. Consent and privacy text follow. Umami goes completely.

## Starting point

main @ `bd81594`. No migration. Builds on 033 (route catalogue, sanitizer, content events), 035 (consent), 060 (erasure job), 062 (deck hosts, the vendor client shape, the e2e stand-in) and 059 (decision counters and alerts). Production has never had analytics on; staging had Umami.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22; `page.js` is a static script without a build step, as today

**Primary Dependencies**: Hono, React + TanStack Router and Query, Caddy 2. Nothing new, and one tracker less.

**Storage**: none in the database. `sessionStorage` for the visit, in the browser

**Testing**: Vitest unit, integration with Testcontainers, Playwright with an in-network stand-in

**E2E tier**: smoke: the events cross the proxy, the environment and an outside company, and a mistake there leaks personal data without anyone noticing. Time, features and consent changes: full.

**UI reference**: text only. `analytics/ConsentPrompt.tsx` and `settings/PrivacySection.tsx` against their own present look; the consent dialog of the public pages (`public/consent-banner.ts`) likewise. No new element or class.

**Past bugs**: `test-locale-and-date-language` (dates in the consent text keep the device's locale, and tests pin it), `host-check-rate-limit` (a deck's own host behaves differently from the main one: test both). `.claude/rules/lessons-tests.md` and `lessons-ui.md` apply.

**Target Platform**: Docker Compose behind Caddy; PWA on Android Chrome and iPhone Safari; public pages in any browser

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: no screen waits for analytics. The sender loads on idle, as today

**Constraints**: web initial bundle ≤ 150 KB gzip, the sender stays a lazy chunk; the content security policy doesn't change; tests never reach PostHog

**Scale/Scope**: two sites, far below the free monthly allowance

## Constitution Check

_Gate checked before research and again after design: pass, two justified exceptions (IV, VIII)._

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | No new route. The consent check is a repository query, the decision is in the eraser service, the call in a client |
| II. One source of truth for contracts | Event names, fields and screens in `@gobbit/shared/analytics`; `pnpm api:openapi` for the config |
| III. Invariants live in the database | No stored data, no migration |
| IV. Private by default | One builder that names every field; the proxy clears all headers; the key only in the worker. **Exception**: the deletion client uses plain `fetch` for one fixed address (see Complexity) |
| V. Tests at the right tier | Unit for the builder, int for erasure and pages, smoke through the real proxy; traceability below |
| VI. Lean, offline-first web | No vendor script; lazy chunk; nothing sent or stored offline |
| VII. Simple, optional, deployable | Off without a token. Env vars approved (see Needs approval). One service fewer |
| VIII. Accountable by default | `account.analytics_erase` and the existing erase events. **Exception**: limits are code constants (see Complexity) |
| IX. Reuse before writing | See Pruned |
| X. One UI system | Text changes in existing elements; screenshots EN and HE because the text gets longer |

### Pruned

| Considered | Why it is out |
|------------|---------------|
| `posthog-js` | 62 to 122 KB, and collects by itself (D789) |
| A table or queue for deletions | The erase job already retries and alerts (D797) |
| A POST option on `createSafeJsonFetch` | Loosens the guard for everyone for one fixed address (D798) |
| A fifth env var for the deletion address | It is a constant; a test passes its own `fetch` |
| An interface for "analytics providers", or keeping Umami beside PostHog | One provider, nobody asked for two |
| `invite-accepted` | Would miss the people it is about (D795) |
| A queue or retry for unsent events | Out of scope in the spec |
| A version on consent answers | No answers exist where it would matter (D800) |
| A list of headers to strip | Clearing all is shorter and complete (D790) |
| Building `page.js` from the shared code | More build rules than it saves (D792) |
| A breakdown by country, recordings, heatmaps, groups, person properties | Out of scope in the spec |
| A deck on share and invite previews | Public cards already redirect to their public page, and private ones must look like missing ones |
| A rate limit on `/stats/e` | The token is public, so a flood can go straight to PostHog anyway; the billing limit is the guard |

## Decisions this plan pins down

Full reasoning in [research.md](research.md). Together they become **ADR-108**.

| ID | Decision |
|----|----------|
| D788 | PostHog Cloud EU, one project, site and deck on each event |
| D789 | Our own sender with `fetch` and `keepalive` |
| D790 | `POST /stats/e` only, 16 KB, all headers cleared |
| D791 | Member id for members, visit id for visitors; a visit ends with idle time, age or identity |
| D792 | `buildCapture` is the filter; `page.js` mirrors it under a parity test |
| D793 | A page view waits for its deck |
| D794 | Visible time in pieces, summed in reports |
| D795 | Five feature events without a card id |
| D796 | The landing page gets fixed screens and three checked campaign tags |
| D797 | Deletion at PostHog is a step of the erasure |
| D798 | A small client with plain `fetch` |
| D799 | Only the worker refuses to start; only it gets the key |
| D800 | Off means stop; earlier answers are checked before switching on |
| D801 | Text follows the events, with a test |
| D802 | A stand-in in the e2e stack; smoke |
| D803 | Umami goes completely; staging off |

## Project Structure

### Documentation (this feature)

```text
specs/076-posthog-analytics/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md
├── contracts/analytics.md
├── checklists/  tasks.md  review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/shared/src/analytics/sanitize.ts → capture.ts   # buildCapture; fixtures in capture-cases.ts
packages/shared/src/analytics/visit.ts                   # new: UUIDv7 and the visit rules
packages/shared/src/analytics/{events,screens,privacy,index}.ts
packages/shared/src/schemas/config.ts
apps/api/src/env.ts                                      # four vars; assertDeletionPair
apps/api/src/public/{analytics,landing*,consent-banner,privacy}.ts, page heads that pass a deck
apps/api/src/analytics/posthog.ts                        # new: deletion client
apps/api/src/repositories/account-deletions.repo.ts      # everAllowedAnalytics
apps/api/src/services/account.{service,events}.ts, worker.ts
packages/api-client/                                     # regenerated
apps/web/src/analytics/{analytics,tracker → sender}.ts   # types.ts goes
apps/web/public/analytics/page.js
apps/web/src/api/{favorites,reactions,survey-response,cached-item}.ts
apps/web/src/search/{SearchResults,AskView}.tsx
apps/web/src/{analytics/ConsentPrompt,settings/PrivacySection}.tsx, about/about-{info,copy}.ts
apps/web/Caddyfile, scripts/{caddy-routes.test,shell-check}.ts
infra/docker-compose{,.local,.e2e}.yml, infra/db-init-e2e/ (removed), infra/README.md
e2e/fake-posthog/{server.mjs,server.test.ts}             # new
e2e/tests/smoke/analytics.spec.ts                        # new
e2e/tests/full/{analytics-consent,app-analytics,waitlist-admin}.spec.ts
.env.example, README.md, CHANGELOG.md, CLAUDE.md, PLAN.md, community-go-list.md
docs/{architecture,adr}.md, docs/design/*.md
```

**Structure Decision**: everything stays where analytics is today. New files: the deletion client, the visit rules, the cached card lookup and the stand-in.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001, FR-009, SC-002 site and deck on each event, both kinds of site | `buildCapture`, page tag, pending page view | `capture.test.ts`, `analytics.test.ts`, unit; `public-pages.int.test.ts`, int; `smoke/analytics.spec.ts`, e2e smoke |
| FR-002, SC-004 nothing without Allow | `allowed()` at every send, `page.js` | `analytics.test.ts`, `page-script.test.ts`, unit; `full/analytics-consent.spec.ts`, e2e full |
| FR-003, FR-004, FR-005 proxy path, size and headers | Caddyfile | `caddy-routes.test.ts`, unit; `smoke/analytics.spec.ts`, e2e smoke |
| FR-006, FR-029 off when unset | `analyticsHead`, config | `analytics.test.ts` (API), unit; `landing-analytics.int.test.ts`, int |
| FR-007 failures are silent | sender | `sender.test.ts`, `page-script.test.ts`, unit |
| FR-008, FR-010, FR-017, SC-003 only known fields | `buildCapture` | `capture.test.ts` (sensitive inputs), unit; parity in `page-script.test.ts` |
| FR-011 visit rules | `visit.ts`, `page.js` | `visit.test.ts`, `page-script.test.ts`, unit |
| FR-012, FR-013 page view fields, campaign tags | `buildCapture` | `capture.test.ts`, unit; `landing-analytics.int.test.ts`, int |
| FR-014, SC-006 visible time once, capped | sender, `page.js` | `sender.test.ts`, `page-script.test.ts` (fake clock), unit; `full/app-analytics.spec.ts`, e2e full |
| FR-015, FR-016 events after success only | mutation and query hooks | tests beside each hook, unit; `full/app-analytics.spec.ts`, e2e full |
| FR-018, FR-019, FR-020, FR-022, FR-024, SC-005 deletion first, retried, skipped when never allowed | `createAccountEraser` | `account.service.test.ts`, unit; the existing erase int test, int |
| FR-021 worker refuses, names only | `assertDeletionPair` | `env.test.ts`, unit |
| FR-023 key only in the worker and never logged | Compose, client | `posthog.test.ts`, unit; a Compose check beside the existing ones, unit |
| FR-025 to FR-027, SC-008 text matches events | copy modules | `privacy-copy.test.ts`, `privacy.test.ts`, `about-info.test.ts`, unit |
| FR-028 Umami gone | everywhere | `git grep -i umami` shows only history (specs, ADRs, change log) |
| FR-030, FR-031 change log, earlier answers | `CHANGELOG.md`, quickstart | reviewed by hand; quickstart step 4 |
| FR-032 tests never reach PostHog | e2e overlay, injected `fetch` | `smoke/analytics.spec.ts` reads the stand-in; the e2e worker has no token or key |
| SC-001 questions answered | quickstart reports | by hand, after switching on |
| SC-007 size limit | lazy chunk | `pnpm budget` |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| A person's usage data is deleted, or not | `account.analytics_erase` (new) | requested; skipped · `never_allowed`, `not_configured` | deletion id, job id | info; `not_configured` warn | aggregate by outcome in `gobbit_decisions_total`; instance in the log by deletion id | none of its own: `not_configured` can't happen while analytics is on (the worker refuses to start) | `account.service.test.ts`, unit |
| An erasure waits because PostHog didn't accept | `account.erase` (existing) | failed · `analytics_<class>`; overdue | deletion id, job id | error | as today | as today: the error, and `overdue` a day late | `account.service.test.ts`, unit; erase int test, int |
| Analytics is on or off for this server | `analytics.config` (existing), one per start | enabled, disabled | host, surfaces, consent mode; never the token | info | instance | none | `analytics.test.ts` (API), unit |
| A member allows or declines | `analytics_consent_events` (existing) | as today | as today | audit row | as today | as today | existing |

An event dropped in the browser (filter, offline, failed) decides nothing about a person and isn't recorded; recording it would itself be tracking.

**Operator controls**: the token turns everything on or off; PostHog's billing limit caps the volume.

## Needs approval

Approved by the maintainer on 2027-01-01, before this spec was written. The PR links this section.

| Name | Purpose | Default | Required |
|------|---------|---------|----------|
| `POSTHOG_PROJECT_TOKEN` | Turns analytics on and names the project; public. Replaces `ANALYTICS_SITE_ID` | empty: off | no |
| `ANALYTICS_UPSTREAM` (existing, new format) | Where Caddy sends events | `https://eu.i.posthog.com` | no |
| `POSTHOG_PROJECT_ID` | Which project to delete from; worker only | empty | only with the token |
| `POSTHOG_PERSONAL_API_KEY` | Secret that allows deleting; worker only | empty | only with the token |

Changed since the approval: with the token set and the other two missing, **the worker** refuses to start, not the whole app (D799).

**External service**: PostHog Cloud, EU, chosen by the maintainer.

## Rollout

- **Migrations**: none.
- **Env / config**: `CHANGELOG.md` gets an entry. **Action required** for a server that had Umami: remove `ANALYTICS_SITE_ID` and `ANALYTICS_UPSTREAM` (a leftover `host:port` value would send events nowhere), and remove the Umami service. Production needs nothing to deploy; switching on is a separate step.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order / flags**: the normal flow, with analytics still off. The maintainer then follows [quickstart.md](quickstart.md) to switch it on and can switch it off the same way.
- **Old clients**: get 404 for the old script and stay off.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| PostHog treats our events or the deletion differently from its documentation | M / M | T001 proves both with a real project. Without one the code still ships switched off, and the proof comes before switching on |
| PostHog's answer is used to serve content from our address | L / H | Only its status code is passed on |
| A header or field leaks personal data | L / H | All headers cleared; fields named one by one; smoke test on what really arrives |
| The two senders drift apart | M / M | One set of cases runs through both |
| A PostHog outage holds up erasures | L / M | Daily retry and the existing alerts; the promised period has room for a day |
| Someone floods the project with made-up events | L / L | Numbers only; the billing limit; our database stays the record |
| A longer consent text pushes the buttons off a small phone | M / M | Screenshots at phone size, EN and HE |
| A member sees usage data missing from their export | L / L | Out of scope in the spec; flagged in READY |

## Settle before starting

- [ ] Re-check 076, D788–D803 and ADR-108 against main.
- [ ] T001 against a real EU project, if the maintainer has provided one. It doesn't block the code, which ships switched off; it blocks switching on.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| IV: `analytics/posthog.ts` calls `fetch` directly | One fixed https address, no part from a request, redirects refused; same shape as the Google and Cloudflare clients (ADR-095) | `createSafeJsonFetch` is GET only; a POST option would widen the guard for every caller |
| VIII: visit, time and size limits can't be tuned by environment | They define what a number means, and changing them mid-way would make reports incomparable. Precedent D584 | Each env var needs its own approval, and nobody would tune them |
