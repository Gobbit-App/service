---
description: "Task list for 059 app metrics and usage poll"
---

# Tasks: App metrics and usage poll

**Input**: Design documents from `/specs/059-app-metrics/`

**Prerequisites**: plan.md (D561–D569), spec.md, research.md, data-model.md, contracts/metrics.md, quickstart.md

**Tests**: REQUIRED. Constitution principle V: every task that adds logic has a matching test task at the right tier, and every row of the plan's traceability table maps to a test task. E2E tier: none (plan), so no Playwright task; SC-004 is covered by the `post-deploy-check` probe (T014).

**Organization**: grouped by user story. US1 (P1) is the MVP; US2 and US3 (P2) are independent of each other.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2 or US3 (spec.md)
- **[Tier]**: test tasks only: `[unit]` `*.test.ts` next to code, `[int]` `*.int.test.ts` in `apps/api/test/` or `packages/db/test/` (Docker)
- No UI in this feature: no `.tsx`/`.css`, no screenshots

## Phase 0: Before starting

- [ ] T000 Settle plan.md § "Settle before starting": the maintainer agrees ADR-092 and D561–D569 (reservation already in specs/README.md). Public page views are out of scope (no counter exists, D567). Rebase on `origin/main` first; 058 has merged, so the migration is `0039` and D544–D555 and ADR-091 are taken

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the dependency, the settings, the registry and the listener that every story uses.

- [X] T001 Add `prom-client` to apps/api/package.json with `pnpm --filter @gobbit/api add prom-client` (R1; no other dependency)
- [X] T002 [P] Default limits in packages/shared/src/usage-limits.ts: `RESEND_DAILY_LIMIT_DEFAULT = 100`, `RESEND_MONTHLY_LIMIT_DEFAULT = 3000`, `CLOUDINARY_CREDITS_LIMIT_DEFAULT = 25`; add the `./usage-limits` subpath export to packages/shared/package.json
- [X] T003 [P] Six optional settings in apps/api/src/env.ts, each `z.…optional()`, never required (even in production): `METRICS_PORT` (int 1–65535), `RESEND_DAILY_LIMIT`, `RESEND_MONTHLY_LIMIT`, `CLOUDINARY_CREDITS_LIMIT` (positive ints, defaults from T002), `MODEL_DAILY_BUDGET_USD` (positive number, no default), `OPENROUTER_MANAGEMENT_KEY` (string, no default); [unit] cases in apps/api/src/env.test.ts: unset is valid in production, a bad port is refused
- [X] T004 [P] [unit] Fixed label sets and overflow in apps/api/src/metrics/catalogue.ts + catalogue.test.ts: `labelOr(set, value)` returns the value or `other` and raises `gobbit_label_overflow_total{metric}`; sets are route patterns (from the registered routes), `QUEUES` values, mail kinds (`sign_in`, `invite`, `waitlist`, `reminder`, `other`), limiter names (`public`, `search`, `invite`, `landing`, `waitlist`), usage resources (contracts/metrics.md)
- [X] T005 Registry in apps/api/src/metrics/registry.ts: one `prom-client` `Registry` per process, default process metrics off, `process` label from the caller, `gobbit_build_info{commit,process}` from `GIT_SHA` (`unknown` when unset), `gobbit_label_overflow_total`
- [X] T006 [unit] Listener in apps/api/src/metrics/server.ts + server.test.ts: `node:http` server on `METRICS_PORT` answering only `GET /metrics` (everything else 404), no server when the port is unset (FR-012), a bind error is logged and never thrown into the caller (FR-001)
- [X] T007 [P] Compose in infra/docker-compose.yml: add `METRICS_PORT: ${METRICS_PORT:-9464}` and the five other new variables (empty defaults, `RESEND_DAILY_LIMIT:-100`, `RESEND_MONTHLY_LIMIT:-3000`, `CLOUDINARY_CREDITS_LIMIT:-25`) to `x-api-env`; no `ports:` on `api` or `worker` (`expose` only); infra/docker-compose.local.yml leaves `METRICS_PORT` unset
- [X] T008 [P] [unit] Compose guard in apps/api/src/metrics/compose-no-ports.test.ts: parse infra/docker-compose.yml and fail if `api` or `worker` has `ports:` (D569)

**Checkpoint**: registry, listener, settings and Compose ready; no metric yet

---

## Phase 2: User Story 1 - Live app health (Priority: P1) 🎯 MVP

**Goal**: the operator reads requests, 5xx, latency, refusals, cache hits, queues and reminder lateness from inside the Compose network.

**Independent Test**: quickstart.md sections 1, 2 and 6.

### Tests for User Story 1

> Write these first and make sure they FAIL before implementation.

- [X] T009 [P] [US1] [unit] Request middleware in apps/api/src/metrics/http-middleware.test.ts: a path with an id counts under its pattern; an unknown path under `unmatched`; 5xx and class labels; an error inside the middleware never fails the request (FR-002, D562)
- [X] T010 [P] [US1] [unit] Job wrapper in apps/api/src/metrics/job-metrics.test.ts: `ok` and `error` runs, duration observed, the handler's error is rethrown unchanged (FR-003)
- [X] T011 [P] [US1] [unit] Series budget in apps/api/src/metrics/series-cap.test.ts: build the api registry, touch every registered route and every label value at its maximum; fail above 3,500 series (SC-003)
- [X] T012 [P] [US1] [int] Both processes in apps/api/test/metrics.int.test.ts: start the app with `METRICS_PORT`, make one 200, one 404 and one rate-limited request, read the metrics and assert the counts; run a job and read the worker queue gauges (oldest age, depth); assert no `@`, deck id or IP appears in the output; assert the main app port answers 404 for `/metrics`

### Implementation for User Story 1

- [X] T013 [US1] Middleware in apps/api/src/metrics/http-middleware.ts: after `next()` read Hono's matched route path and status, observe `gobbit_http_requests_total{route,status_class}` and `gobbit_http_request_duration_seconds{route}` (buckets 0.025, 0.1, 0.25, 0.5, 1, 2.5); mount it first in apps/api/src/app.ts, before `requestLog()`, `cors`, `csrf` and `bodyLimits`, only when metrics are on, so their refusals are counted (D562); [unit] in T009 asserts a 403 from `csrf` and a 413 from `bodyLimits` are counted
- [X] T014 [P] [US1] Public-host probe in the post-deploy check script (`pnpm post-deploy-check`, find it with `grep -rn post-deploy-check package.json scripts e2e`): ask `/metrics` and `/api/metrics` through the public host, fail if either answers a line starting `# HELP` (SC-004, D569)
- [X] T015 [US1] Refusals and cache: check that every anonymous limiter (the `publicRateLimit` uses in apps/api/src/app.ts, the waitlist and landing limiters) records the `rate_limit.refused` decision event, which `gobbit_decisions_total` then counts (no separate counter); add the missing events and a [unit] assertion per limiter in apps/api/src/middleware/public-rate-limit.test.ts; count the page cache in apps/api/src/public/page-cache.ts consumers (`gobbit_public_page_cache_total{result}` where the cache is read in apps/api/src/public/responses.ts or its caller); [unit] assertions in the matching existing test files
- [X] T016 [US1] Query budget in apps/api/src/services/search-wiring.ts + the budget service (`find apps/api/src -name 'query-budget*'`): `gobbit_query_budget_used`/`_limit{scope="global"}` as scrape-time gauges and `gobbit_query_budget_refused_total{scope}` on refusal (D568); [unit] in query-budget.test.ts
- [X] T017 [US1] Queue stats query in apps/api/src/repositories/usage.repo.ts: one grouped query over pg-boss's job table giving depth per queue and state and the oldest `created` job age, cached for 10 s (D564, R5); the int test T012 covers it against a real pg-boss schema
- [X] T018 [US1] Job wrapper in apps/api/src/metrics/job-metrics.ts: `withJobMetrics(queue, handler)` records `gobbit_job_runs_total{queue,result}` and `gobbit_job_duration_seconds{queue}` (buckets 0.1, 0.5, 2, 10, 60); wrap every `boss.work` handler in apps/api/src/worker.ts; register the queue gauges from T017 as `collect()` callbacks
- [X] T019 [US1] Reminder lateness in apps/api/src/services/notify.service.ts: where a reminder notification is sent observe `gobbit_reminder_lateness_seconds` (send time minus due time, buckets 10, 60, 180, 600, 900); [unit] in the notify.service test file with a fake clock
- [X] T020 [US1] Start the listeners: apps/api/src/server.ts and apps/api/src/worker.ts call `startMetricsServer(env, registry)` after the app is ready and stop it on shutdown; the worker's registry has `process="worker"`

**Checkpoint**: US1 works alone; K2 could already scrape request and queue health

---

## Phase 3: User Story 2 - Decisions are countable (Priority: P2)

**Goal**: every decision event also raises a counter.

**Independent Test**: quickstart.md section 3.

### Tests for User Story 2

- [X] T021 [P] [US2] [unit] Counter in apps/api/src/lib/decision-event.test.ts: `record()` raises `gobbit_decisions_total{event,outcome}` by one; `reason`, `requestId` and subjects are not labels; the 201st distinct event name counts as `other` and raises the overflow counter; with no registry configured `record()` behaves as today (FR-004, D563)

### Implementation for User Story 2

- [X] T022 [US2] Hook in apps/api/src/lib/decision-event.ts: import the counter from apps/api/src/metrics/registry.ts and increment it inside `record()` after the log line; a metrics error never throws out of `record()`; keep the exported types unchanged

**Checkpoint**: US2 done

---

## Phase 4: User Story 3 - Limits and growth as gauges (Priority: P2)

**Goal**: an hourly `usage-poll` fills gauges for mail, Cloudinary, OpenRouter, model spend and growth; each vendor call is a decision event.

**Independent Test**: quickstart.md sections 4 and 5.

### Tests for User Story 3

- [X] T023 [P] [US3] [int] Migration and constraints in packages/db/test/mail-sends.int.test.ts: round trip with the down file; CHECK refuses a `kind` or `outcome` outside the sets; the table has no column holding an address, hash, user id or subject (data-model)
- [X] T024 [P] [US3] [unit] Recording mailer in apps/api/src/mail/recording-mailer.test.ts and apps/api/src/mail/resend-mailer.test.ts: `sent` row and `mail.send` event on success; `failed` on a provider error; `quota` when the typed error from `ResendMailer` carries status 429 or a `*_quota_exceeded` name (and `failed` for a message that merely contains the word "quota"); every real mailer is wrapped, the console and memory ones are not; a failed insert is logged and never fails the send; the event carries `kind` and a correlation id and no address (FR-006)
- [X] T025 [P] [US3] [int] Counts in apps/api/test/mail-sends.int.test.ts (first confirm in the Resend docs that its day and month windows are UTC and note it in implementation-notes.md; a retried reminder may count twice, accepted, data-model): day and month `sent` counts by kind use UTC boundaries; `failed` and `quota` rows are not counted as sent; rows older than 62 days are deleted by the prune
- [X] T026 [P] [US3] [unit] Poll in apps/api/src/services/usage-poll.service.test.ts with a fake `safe-fetch`: all sources ok sets `used` and `limit` gauges; one failing source keeps its old gauge and timestamp, others update, and a `usage_poll.vendor` event with outcome and reason is written; an unset key gives `not_configured` once per run and no error; a timeout gives `timeout`; `usage_poll.run` is `ok`, `partial` or `failed`; the poll's own calls go only through `safe-fetch` (FR-007–FR-010, FR-013)

### Implementation for User Story 3

- [X] T027 [US3] Table in packages/db/src/schema/mail-sends.ts: `id` "uuid, default random, primary key"; `kind` "text, not null, CHECK in (`sign_in`, `invite`, `waitlist`, `reminder`, `other`)"; `outcome` "text, not null, CHECK in (`sent`, `failed`, `quota`)"; `created_at` "timestamptz(3), not null, default now"; index `mail_sends_created_idx` on `created_at desc`; export from packages/db/src/schema/index.ts
- [X] T028 [US3] `pnpm db:generate`, rename to packages/db/migrations/0039_mail_sends.sql and write packages/db/migrations/down/0039_mail_sends.down.sql
- [X] T029 [US3] Add required `kind` to `MailMessage` in apps/api/src/mail/mailer.ts and set it at the five call sites: apps/api/src/services/auth.service.ts (`sign_in`), memberships.service.ts (`invite`), waitlist.service.ts and waitlist-admin.service.ts (`waitlist`), notify.service.ts (`reminder`); fix the test fakes that typecheck flags
- [X] T030 [US3] First, in apps/api/src/mail/resend-mailer.ts, extend `ResendLike`'s error with `statusCode` and `name` and throw a typed `MailSendError { status, name }` carrying them (message unchanged). Then the recording mailer in apps/api/src/mail/recording-mailer.ts: wraps the real `Mailer`, writes a `mail_sends` row through apps/api/src/repositories/mail-sends.repo.ts and records `mail.send` through `decisionLogger` (catalogue `sent | failed | quota`); apply it in apps/api/src/mail/create-mailer.ts to the Resend and SMTP mailers (console and memory stay unwrapped); `createMailer` now takes the `Db`, so update its callers apps/api/src/server.ts and apps/api/src/worker.ts and the create-mailer tests
- [X] T031 [US3] Repositories: apps/api/src/repositories/mail-sends.repo.ts (`insert`, `countSentSince(kind grouped)`, `pruneOlderThan`) and, in apps/api/src/repositories/usage.repo.ts, growth counts (users, decks, cards, waitlist) and model spend per UTC day by feature from `llm_calls` (`embed_item`, `embed_query`, `embed_draft` to `embeddings`; `ask` to `ask`; `extract`, `extract_escalated` to `extraction`)
- [X] T032 [US3] Poll service in apps/api/src/services/usage-poll.service.ts: ordered sources, each with a 10 s timeout and no retry: mail day and month totals and the same by kind as `gobbit_mail_sent{kind,window}` (database, limits from env), Cloudinary Admin API `usage` using `CLOUDINARY_URL` credentials, OpenRouter `GET /api/v1/credits` using `OPENROUTER_MANAGEMENT_KEY`, model spend against `MODEL_DAILY_BUDGET_USD`, growth; sets the gauges in contracts/metrics.md; one `usage_poll.vendor` event per source and one `usage_poll.run` per run; prunes `mail_sends` after counting; a failed source never stops the next
- [X] T033 [US3] [unit] jobs/usage-poll.test.ts first: the schedule is hourly and the work is registered with a singleton key so a restart does not run it twice (spec edge case). Then the job in apps/api/src/jobs/usage-poll.ts and `QUEUES.usagePoll = 'usage-poll'` in apps/api/src/jobs/queues.ts; register it in apps/api/src/jobs/ensure-queues.ts; in apps/api/src/worker.ts add `boss.schedule(QUEUES.usagePoll, '0 * * * *')` and `boss.work` with a singleton key so a restart runs it once; confirm `pnpm job:run usage-poll` works (quickstart section 4)

**Checkpoint**: US3 done; all rows of the Track K table can be read from the app

---

## Phase 5: Close-out

**Purpose**: keep the repository's docs and gates true

- [X] T034 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int` pass; no `pnpm api:openapi` needed (no route change; confirm CI's drift check is clean)
- [X] T035 [P] docs/design/metrics.md (new): copy contracts/metrics.md, the runbook lines for the limit variables, "Deviations from the plan" from implementation-notes.md; one-line link from docs/design/deployment.md
- [X] T036 [P] docs/adr.md: ADR-092 (D561 and D565); docs/architecture.md: one index row and at most a line or two in the summary (keep it < 250 lines)
- [X] T037 [P] README.md env table (six variables) and CHANGELOG.md entry: no Action required; note that K2 needs `METRICS_PORT` and that the mail count under-reports for the first day after deploy
- [X] T038 [P] CLAUDE.md ground rule: one line under "Accountability" or a new "Metrics" rule (internal port only, fixed label sets, decisions counted in `decisionLogger`, vendor calls only through `safe-fetch`)
- [X] T039 PLAN.md: link this spec under Phase 11.2; community-go-list.md: tick K1 only when the PR merges and `pnpm post-deploy-check` passes, and add the done row in Tracking
- [X] T040 Run quickstart.md sections 1–7, and measure SC-002 once: median latency of 500 requests to one cheap route with `METRICS_PORT` unset and set, record both in implementation-notes.md (≤ 5 % slower)
- [ ] T041 `/speckit-converge` until it reports Converged, then `/ponytail:ponytail-review`

---

## Dependencies & Execution Order

- **Phase 0** first; **Foundational** blocks all stories (T001 before T005; T002 before T003 and T032; T005 before everything that registers a metric)
- **US1** (MVP) needs Foundational only; T017 before T018; T013, T015, T016, T019 touch different files and can run in parallel after T005
- **US2** needs only T005 and is independent of US1 and US3
- **US3** needs Foundational; T027 → T028 → T029/T030 → T031 → T032 → T033; the tests T023–T026 are written first
- **Close-out** after all stories

### Parallel opportunities

- Foundational: T002, T003, T004, T007, T008 together after T001
- US1 tests T009–T012 together; implementation T013, T014, T015, T016, T019 together
- US3 tests T023–T026 together; T027 and T029 are different files but T030 needs both
- Close-out docs T035–T038 together

## Implementation Strategy

- **MVP**: Phase 0, Foundational and US1 (T000–T020): the API and Jobs rows of the Track K table, enough for K2 to scrape.
- **Then** US2 (one small task pair) and US3 (the largest piece: table, recording mailer, poll). Merge as three PRs if wanted: PR 1 = Foundational + US1, PR 2 = US2, PR 3 = US3 with the migration.
- Log decisions the plan did not make and deviations in `implementation-notes.md` as you go.

## Notes

- [P] tasks = different files, no dependencies
- Commit after each task or logical group (conventional commits, e.g. `feat(api): …`)
- Env vars are approved (2026-12-05); no other variable may be added without approval

---

## Phase 6: Convergence

- [X] T042 Give `mail.send` the request or job id the plan's Accountability table names instead of the per-process boot id: add an optional correlation id to the send path (`MailMessage` or the recording mailer call) and set it at the five call sites that have one; keep `bootId` only as the fallback, and extend recording-mailer.test.ts to assert the id is used per plan: Accountability `mail.send` / Constitution VIII (partial)
- [X] T043 Assert, in apps/api/test/metrics.int.test.ts, that the rate-limited request also raises `gobbit_decisions_total{event="rate_limit.refused"}`, and add one case per anonymous limiter bucket (`public_read`, `public_search`, `waitlist`) per T015 and FR-002 (partial)
- [X] T044 Add a unit case that `createApp` mounts no metrics middleware and answers as before when `getMetrics()` is undefined (no `gobbit_http_*` series, same responses), per FR-012 (partial)
