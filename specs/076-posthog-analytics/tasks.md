---

description: "Tasks for 076 PostHog analytics"
---

# Tasks: PostHog analytics for both sites

**Input**: Design documents from `specs/076-posthog-analytics/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: re-check 076, D788–D803 and ADR-108 against main (plan § Settle before starting). The four env vars are approved (plan § Needs approval). No dependency, no migration.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: smoke for the path through the proxy, full for the rest, from plan Technical Context.

**One release**: all stories ship in one pull request. The old consent text must never stand beside the new sending, and the code ships switched off.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US5 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

---

## Phase 1: Setup

- [ ] T001 Prove the two PostHog calls with a real EU project as in quickstart.md "Prove the two calls", using a project and key the maintainer provides. Never commit either. Write the result in specs/076-posthog-analytics/implementation-notes.md. Without a project, write "unproven" there and in the pull request, and go on. If an answer differs from contracts/analytics.md §4 or §5, stop and report it as a spec issue.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the filter, the visit and the settings every story uses.

- [ ] T002 Shared event tables in packages/shared/src/analytics/events.ts and screens.ts: the allowed fields per event, from data-model.md `FeatureEvent` (`FeatureEvent.found`, `FeatureEvent.outcome`, `FeatureEvent.type`, `FeatureEvent.reaction`), replacing the rule that every event has `channel`; the two landing screens in `PUBLIC_SCREENS` (contracts/analytics.md §2).
- [ ] T003 [P] New packages/shared/src/analytics/visit.ts: `Visit.id`, `Visit.startedAt`, `Visit.lastAt` and `Visit.identity` of data-model.md, and the rules under its table. Clock, random source and storage are parameters.
- [ ] T004 [unit] packages/shared/src/analytics/visit.test.ts: valid UUIDv7 whose time is `startedAt`; same visit within the limits; a new one after 30 minutes, after 24 hours, on sign-in, on sign-out and for unreadable storage; a `$pageleave` never starts one; memory only when storage throws. Depends on T003.
- [ ] T005 Replace packages/shared/src/analytics/sanitize.ts by capture.ts with `buildCapture(input, context)` (D792): by data-model.md `CaptureBody.api_key`, `CaptureBody.event`, `CaptureBody.distinct_id`, `CaptureBody.timestamp`, `CaptureBody.properties.$session_id`, `CaptureBody.properties.$process_person_profile`, `CaptureBody.properties.$geoip_disable`, `CaptureBody.properties.$host`, `CaptureBody.properties.$pathname`, `CaptureBody.properties.$current_url`, `CaptureBody.properties.screen_name`, `CaptureBody.properties.deck_id`, `CaptureBody.properties.$referring_domain`, `CaptureBody.properties.$device_type`, `CaptureBody.properties.$screen_width`, `CaptureBody.properties.$screen_height`, `CaptureBody.properties.$browser_language`, `VisiblePiece.properties.$prev_pageview_pathname`, `VisiblePiece.properties.$prev_pageview_duration`, `Campaign.properties.utm_source`, `Campaign.properties.utm_medium`, `Campaign.properties.utm_campaign`, and `FeatureEvent.found`, `FeatureEvent.outcome`, `FeatureEvent.type`, `FeatureEvent.reaction` as listed per event by T002. Null when `CaptureBody` says no body is built. Nothing is copied by loop from the input. Export it from index.ts and delete `BEFORE_SEND_HOOK`, `TrackerPayload` and `sanitizePayload`. Depends on T002.
- [ ] T006 [unit] packages/shared/src/analytics/capture-cases.ts (fixtures: input, context, expected body or null) and capture.test.ts in place of sanitize.test.ts: each event; member and visitor; each optional field valid, invalid and missing; a fixed set of sensitive inputs (title, search words, question, email in the address, in a campaign tag and in the referrer, deck address, names) that appear in no body (SC-003); no consent, offline, unknown screen and foreign host give null. Mark the page-view and time cases that `page.js` must match. Depends on T005.
- [ ] T007 [P] Settings: data-model.md `Env.POSTHOG_PROJECT_TOKEN`, `Env.POSTHOG_PROJECT_ID` and `Env.POSTHOG_PERSONAL_API_KEY` in apps/api/src/env.ts in place of `ANALYTICS_SITE_ID`, and an exported assertion for `Env.deletionPair`. Validation errors name the variable and never print its value. Cases in apps/api/src/env.test.ts: each format, empty is unset, a `phx_` value as the token is refused, each incomplete pair, token without the pair, pair without the token (allowed).
- [ ] T008 `AnalyticsConfig.token` and `AnalyticsConfig.host` of data-model.md in packages/shared/src/schemas/config.ts and apps/api/src/routes/config.ts, with config.test.ts, packages/shared/src/schemas/auth.test.ts and the web fixtures that hold `siteId` (about/about-info.test.ts, deck-header/DeckHeader.test.tsx, settings/SettingsScreen.test.tsx, analytics/ConsentPrompt.test.tsx). Run `pnpm api:openapi`. Depends on T007.
- [ ] T009 `POSTHOG_PROJECT_TOKEN` for api and worker, `POSTHOG_PROJECT_ID` and `POSTHOG_PERSONAL_API_KEY` for the worker only (FR-023), and data-model.md `Env.ANALYTICS_UPSTREAM` for web with its new default, in infra/docker-compose.yml, infra/docker-compose.local.yml and .env.example. The `umami` service, its profile and its variables go from docker-compose.local.yml (the e2e one goes in T017). The two deletion variables go in the worker's own `environment`, not in `x-api-env`. infra/docker-compose.production.yml needs no change: it is layered on the base file. A case in infra/production-deploy.test.ts that reads the base file as text (no YAML package): the two deletion variables appear in the `worker` block and nowhere else. Depends on T007.

**Checkpoint**: an event can be built and is proven clean. Nothing sends yet.

---

## Phase 3: User Story 1 - See what is used on both sites (Priority: P1) 🎯 MVP

**Goal**: page views with screen, site and deck arrive, from members and visitors, on both kinds of site.

**Independent Test**: allow as member and visitor on both kinds of site, open screens, read the stand-in; repeat with "No thanks" and read nothing.

- [ ] T010 [P] [US1] Proxy in apps/web/Caddyfile per contracts/analytics.md §3 and §4, data-model.md `Env.ANALYTICS_UPSTREAM` and D790, in place of the two Umami paths, on the main and the deck hosts. Update apps/web/scripts/caddy-routes.test.ts [unit] (the one path, method, size, cleared headers, empty query, status-only answer, 404 for the rest), shell-check.ts and shell-check.test.ts. Run `caddy validate` and try the block once against an echo server that also sets a cookie and answers HTML, query string included.
- [ ] T011 [P] [US1] Page tag in apps/api/src/public/analytics.ts per contracts/analytics.md §2: screen always required, optional deck id. Pass the deck in public/pages.ts; share/share.service.ts passes none for either preview, and a case there checks that the tag of a public, a private and a missing card is the same. The fixed screens in routes/landing.ts and public/landing.ts. `analytics.config` logs no token. Update public/analytics.test.ts, landing.test.ts, pages.test.ts, share/share.service.test.ts [unit]. Depends on T002, T007.
- [ ] T012 [US1] [int] apps/api/test/landing-analytics.int.test.ts and public-pages.int.test.ts: both landing screens, a main-host and a deck-host page with their deck, a not-found page and an unset token without a tag. Depends on T011.
- [ ] T013 [US1] apps/web/public/analytics/page.js: remove the script loading and the hook; build and send the page view itself, as `buildCapture` and `visit.ts` do, only after Allow and only on `data-domains`. Consent dialog code stays as it is. Nothing is stored before Allow, and "No" removes the visit. A page restored by the browser (`pageshow` with `persisted`) sends a page view again. Depends on T005, T003, T011.
- [ ] T014 [US1] [unit] apps/web/src/analytics/page-script.test.ts: every marked case of capture-cases.ts gives the same body as `buildCapture`; the visit rules of T004; nothing sent or stored before an answer and after "No"; a restored page sends a page view; a failing `fetch` is silent. Keep public/analytics/page.test.ts passing. Depends on T006, T013.
- [ ] T015 [P] [US1] Replace apps/web/src/analytics/tracker.ts by sender.ts (lazy chunk): takes an input, runs `buildCapture` with the context read at send time, posts as in D789, never throws. Delete types.ts. sender.test.ts [unit] in place of tracker.test.ts: request options, null is not sent, rejected and thrown `fetch` are silent. Depends on T003, T005.
- [ ] T016 [US1] apps/web/src/analytics/analytics.ts on the sender: page view waits for the deck (D793; the deck comes from the route's parameters and the existing cache lookup, on a deck host from the config), one page view per screen, a new one for a new visit, the visit removed on "off" and on sign-out, existing consent and member-change rules unchanged, `trackContent` unchanged for its callers. analytics.test.ts [unit]: deck in the cache, deck arriving later, leaving before it arrives, deck host, sign-in and sign-out, answer turned on and off. Depends on T008, T015.
- [ ] T017 [P] [US1] Stand-in e2e/fake-posthog/{server.mjs,server.test.ts} per contracts/analytics.md §6, modelled on e2e/fake-cloudflare. In infra/docker-compose.e2e.yml: the service, `ANALYTICS_UPSTREAM` for web, a dummy `POSTHOG_PROJECT_TOKEN` for api only, `umami` and infra/db-init-e2e/ removed. Its port beside `CLOUDFLARE_PORT` in e2e/run.ts, e2e/lib/stack-config.ts and e2e/lib/stack.ts, with their tests.
- [ ] T018 [US1] [e2e:smoke] New e2e/tests/smoke/analytics.spec.ts: a visitor on a public page and a member in the app each press Allow; the stand-in received one page view each with the right `$host`, screen and deck; its headers are only those of contracts/analytics.md §4 plus what the proxy's own client adds, with no address, cookie, referrer or browser identification. A share preview of a private card has no deck in its tag. Update smoke/landing.spec.ts and smoke/web.spec.ts for the new tag and paths. Depends on T010, T013, T016, T017.
- [ ] T019 [US1] [e2e:full] e2e/tests/full/analytics-consent.spec.ts, app-analytics.spec.ts and waitlist-admin.spec.ts on the stand-in: nothing arrives unanswered, after "No" and after switching off in Settings; signing out ends the member's id; a deck on its own host sends its host and deck. Run the other full specs that touch consent or `/analytics/page.js` (landing, media-public, own-deck-note, report-a-problem, account-undo) and fix what the change breaks. Depends on T018.

**Checkpoint**: page views work everywhere.

---

## Phase 4: User Story 2 - A person's usage data goes when their account goes (Priority: P1)

**Goal**: erasing an account deletes the person at PostHog first.

**Independent Test**: erase an account that had allowed analytics against an injected `fetch`; see one request and then the account gone; make it fail and see the account kept.

- [ ] T020 [P] [US2] New apps/api/src/analytics/posthog.ts per contracts/analytics.md §5, data-model.md `DeletionRequest.distinct_ids` and `DeletionRequest.delete_events`, D798: shape of domains/cloudflare.ts, errors named as in data-model.md `account.analytics_erase`. posthog.test.ts [unit]: accepted; `deletion_errors` filled; 4xx, 5xx, redirect, timeout, network; no key, id or answer text in any error. Depends on T007.
- [ ] T021 [P] [US2] `everAllowedAnalytics(userId)` in apps/api/src/repositories/account-deletions.repo.ts, from `analytics_consent_events`.
- [ ] T022 [US2] The step in `createAccountEraser` in apps/api/src/services/account.service.ts, right after the person's row is read and before any deck changes (D797); `account.analytics_erase` with data-model.md `account.analytics_erase.outcome`, `account.analytics_erase.reason`, `account.analytics_erase.deletionId` and `account.analytics_erase.jobId` in account.events.ts. account.service.test.ts [unit]: once allowed and later declined still deletes; never allowed makes no call; no access gives the warning and the erasure goes on; a failure throws before any other step. Depends on T020, T021.
- [ ] T023 [US2] apps/api/src/worker.ts: the assertion of T007 right after `parseEnv()`, and the client passed to the eraser when the pair is set, whether or not the token is (FR-022). Depends on T022.
- [ ] T024 [US2] [int] apps/api/test/account-erasure.int.test.ts with an injected `fetch`: accepted, then erased; refused, then account, decks and images untouched, `account.erase` failed with `analytics_5xx`, and the next run succeeds; never allowed, no request. Depends on T022.

**Checkpoint**: analytics may be switched on as far as deletion is concerned.

---

## Phase 5: User Story 5 - Know what is collected and by whom (Priority: P1)

**Goal**: every text is true.

**Independent Test**: read the texts and compare with data-model.md.

- [ ] T025 [P] [US5] Consent question, dialog, settings and landing note, English and Hebrew, in packages/shared/src/analytics/privacy.ts: PostHog, stored in the EU; counted: screens, time on them, device, language, referring site and the features used; not counted: text, search words, questions, answers, name, address. The existing button labels and their weight stay. privacy-copy.test.ts [unit]: both languages have the same parts, and a list ties each event name of events.ts to the phrase that covers it, so an event without one fails (D801). Depends on T002.
- [ ] T026 [P] [US5] apps/api/src/public/privacy.ts: PostHog among the companies, what it receives, EU storage, one year plus up to about two months, backups, what "off" does and what erasing does, new `UPDATED`; no "own server". privacy.test.ts [unit].
- [ ] T027 [P] [US5] apps/web/src/about/{about-copy,about-info}.ts: Umami's credit goes. Update about-info.test.ts, about-copy.test.ts, AboutSheet.test.tsx and reader-copy.test.ts [unit].
- [ ] T028 [US5] Look at the longer texts in apps/web/src/analytics/ConsentPrompt.tsx, apps/web/src/settings/PrivacySection.tsx and the dialog of apps/api/src/public/consent-banner.ts, in English and Hebrew. Dates keep the device's locale (past bug `test-locale-and-date-language`). Change markup only if the buttons leave a 412 px screen, and then as the sibling dialogs scroll. Screenshots: phone 412 px + desktop 1280 px, light + dark, EN + HE, compared with the same screens on main. Depends on T025.

---

## Phase 6: User Story 3 - See which features matter (Priority: P2)

**Goal**: five events for what people do.

**Independent Test**: use each feature once and read one event each from the stand-in.

- [ ] T029 [US3] New apps/web/src/api/cached-item.ts: the card's type and deck from the query cache (the card, then lists), or nothing. With cached-item.test.ts [unit]. Never a request.
- [ ] T030 [US3] `card-favorited`, `card-reacted` and `survey-answered` on success in apps/web/src/api/favorites.ts, reactions.ts and survey-response.ts, adding only, with the card from T029. Cases beside each [unit]: add, remove, failure, card not in the cache. Depends on T016, T029.
- [ ] T031 [P] [US3] `search-run` in apps/web/src/search/SearchResults.tsx and `ask-asked` in AskView.tsx, by data-model.md `FeatureEvent.found` and `FeatureEvent.outcome` and their "Sent when". SearchResults.test.tsx and AskView.test.tsx [unit]: found, nothing found, refetch and cached list send nothing more, a new query sends one; each outcome; no words in any call. No visible change, so no screenshots. Depends on T016.

---

## Phase 7: User Story 4 - See where people spend time (Priority: P2)

**Goal**: visible time per screen.

**Independent Test**: fake clock; the sum equals the visible time.

- [ ] T032 [US4] The clock of D794 in apps/web/src/analytics/sender.ts, used by analytics.ts on navigation, hide and show, with data-model.md `VisiblePiece`; switching off or changing member drops the running piece. [unit] in sender.test.ts and analytics.test.ts: the four acceptance scenarios of User Story 4, under a second, off in the middle, coming back after 30 minutes gives a new visit and a new page view. Depends on T016.
- [ ] T033 [US4] The same in apps/web/public/analytics/page.js, with the same cases and the marked time cases of capture-cases.ts in page-script.test.ts [unit]. Depends on T014.
- [ ] T034 [US4] [e2e:full] e2e/tests/full/app-analytics.spec.ts: one search, one favorite and a few seconds on a screen arrive as `search-run`, `card-favorited` and `$pageleave` with the deck and nothing else. Depends on T019, T030, T031, T032.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T035 `git grep -i umami` and `git grep ANALYTICS_SITE_ID`: what is left is history only (specs, superseded ADRs, change log). Fix comments in code that explain the old tool (D803).
- [ ] T036 [P] CHANGELOG.md: the variables, and **Action required** for a server that ran Umami (plan § Rollout). README.md and infra/README.md: setup, switching on and off (link to quickstart.md), Umami's sections out.
- [ ] T037 [P] docs/adr.md: ADR-108 from D788–D803, with the superseded parts of ADR-062, ADR-066 and ADR-068 marked. Its row in docs/architecture.md, and the map there. docs/design/: privacy.md (erasure step, D581 superseded), web-pwa.md, public.md, deployment.md, testing.md, waitlist.md, metrics.md, custom-domains.md and i18n.md where they describe analytics. Say there that time is summed.
- [ ] T038 [P] CLAUDE.md (Analytics and Account deletion lines), PLAN.md and community-go-list.md (I6 and its mentions).
- [ ] T039 `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:int && pnpm test:e2e && pnpm build:web && pnpm budget`; quickstart.md "Automated". Write the budget's before and after in implementation-notes.md (SC-007). Copy deviations to docs/design/web-pwa.md and privacy.md.

---

## Dependencies & Execution Order

- T001 first, without blocking. T002 and T007 open everything else.
- US1 needs Phase 2. US2 needs only T007. US5 needs only T002. US3 and US4 need T016.
- Phase 8 last.

## Parallel examples

- Phase 2: T003 with T002; T007 with T005.
- After Phase 2: T010, T011, T015 and T017 together; US2 (T020, T021) and US5 (T025, T026, T027) beside them.

## Implementation strategy

Build US1, then US2 and US5, then US3 and US4. The pull request holds all of them (see "One release"). Merging changes nothing for people: analytics stays off until the maintainer follows quickstart.md.
