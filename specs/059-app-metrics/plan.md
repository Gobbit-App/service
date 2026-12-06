# Implementation Plan: App metrics and usage poll

**Branch**: `059-app-metrics` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md) | **Roadmap**: `community-go-list.md` K1, `PLAN.md` § Phase 11.2

**Input**: Feature specification from `/specs/059-app-metrics/spec.md`

## Summary

Each process (`api`, `worker`) gets one in-memory metrics registry and serves it on its own internal port, read by Alloy (K2). The api adds a request middleware (route pattern, status, latency) and counts rate-limit refusals and public page cache hits; the worker wraps every queue handler (duration, failures), reads queue depth and oldest age at scrape time, and observes reminder lateness. `decisionLogger.record` also bumps one counter, so every decision event is counted with no call-site work. A new hourly `usage-poll` job reads Cloudinary, OpenRouter and the database into gauges, each vendor call its own decision event. Mail has no record today, so a small `mail_sends` table (kind, outcome, time; no address) written by a recording mailer gives the day and month counts that survive restarts.

## Starting point

main @ `28b376a` (057 merged), latest migration `0037_own_deck_note`. Builds on ADR-060 (decision events), ADR-074 / D342 (Healthchecks dead man's switch, which stays), and the worker's pg-boss schedule pattern in `worker.ts`. 058 (Google sign-in) is open on its own branch and reserves D544–D555 and ADR-091; its migration will also be `0038`, so whichever merges second renumbers. There is no metrics code, no `prom-client`, and no mail record in the repo today (checked: no `mail` table in `packages/db/src/schema`, five `mailer.send` call sites).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono, Drizzle, pg-boss as today; **new: `prom-client`** (justified in research.md R1)

**Storage**: PostgreSQL 17; one new table `mail_sends` (data-model.md)

**Testing**: Vitest unit (labels, catalogue fallback, series cap, poll with fake fetch), integration with Testcontainers (api + worker metrics, `mail_sends`, poll); post-deploy probe

**E2E tier**: none — nothing user-facing changes (constitution V); SC-004 (the public host answers no metric) is covered by `pnpm post-deploy-check`, which is no-identity and already runs after every deploy

**UI reference**: none — no UI

**Target Platform**: Docker Compose on Dokploy; the metrics ports are `expose`d inside the Compose network only

**Project Type**: pnpm monorepo — API + worker

**Performance Goals**: median request ≤ 5 % slower (measured once in the close-out run, T040), a scrape under 1 s (SC-002); api under 2,000 and worker under 600 series in normal use (SC-003, research R8)

**Constraints**: no deck, user, address or IP label; metrics never fail a request; vendor calls only through `safe-fetch`; AI keys and vendor keys optional

**Scale/Scope**: a few thousand members; two processes scraped every 15–60 s

## Constitution Check

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | No new routes on the main app. The metrics server is a tiny separate listener; the poll is a job calling a service, which calls repositories (`usage.repo.ts`, `mail-sends.repo.ts`) |
| II. One source of truth for contracts | No OpenAPI change (the metrics port is not part of the API). New env vars go through `envSchema`; limit defaults in `@gobbit/shared/usage-limits`; metric names in `contracts/metrics.md`, copied to `docs/design/metrics.md` at close-out |
| III. Invariants live in the database | `mail_sends` has CHECKs on `kind` and `outcome`; migration `0038` plus `down/` file. Counts are read from the table, never held in memory |
| IV. Private by default | Labels come from fixed sets; `mail_sends` stores no address or hash; the port is unreachable from Caddy; vendor calls through `safe-fetch`; secrets never logged |
| V. Tests at the right tier | Unit, int and the post-deploy probe; E2E none with reason above; traceability below |
| VI. Lean, offline-first web | N/A, no web change |
| VII. Simple, optional, deployable | One new dependency (R1). Six env vars, all optional, **approved by the maintainer 2026-12-05**; unset means the metrics server is off, the poll skips that call. `main` stays deployable: the Compose change only adds `METRICS_PORT` |
| VIII. Accountable by default | Accountability table below; every event asserted in a test; limits are env vars with defaults in `@gobbit/shared` |
| IX. Reuse before writing | R1–R4: reuse `decisionLogger`, `QUEUES`/`boss.schedule` pattern, `safe-fetch`, `llm_calls`, the existing `x-api-env`; `prom-client` over hand-written exposition |
| X. One UI system | N/A, no UI |

Re-checked after design: no violations; Complexity Tracking is empty.

## Decisions this plan pins down

Reserved range D561–D569 (058 holds D544–D555); ADR-092 if the maintainer agrees D561 and D565 outlive the feature.

| ID | Decision | ADR? |
|----|----------|------|
| D561 | One registry per process (`prom-client`, default process metrics off). A separate `node:http` listener on `METRICS_PORT` answers only `GET /metrics`; with the variable unset nothing listens. Deployed Compose sets it and uses `expose`, never `ports`; Caddy has no route to it | yes → ADR-092 |
| D562 | The api middleware records `route pattern` (Hono `routePath`; any unmatched request is the single label `unmatched`), status class and latency after `next()`. It is mounted first, before `cors`, `csrf` and `bodyLimits`, so their 403 and 413 refusals count too, and it cannot throw into the request (errors are swallowed and counted) | no |
| D563 | `decisionLogger.record` increments `gobbit_decisions_total{event,outcome}`. `reason` is not a label. The set of event names is bounded by a cap (200); beyond it, `event="other"` | no |
| D564 | Queue depth, oldest waiting age and per-queue gauges are computed at scrape time from pg-boss's own tables with one grouped query (`usage.repo.ts`); failures and duration come from a `withJobMetrics(queue, handler)` wrapper around each `boss.work` handler. Reminder lateness is observed in `notify.service` where it sends (now minus due time) | no |
| D565 | Mail is recorded in `mail_sends(kind, outcome, created_at)` by a recording mailer wrapped around the real one in `create-mailer`. `MailMessage` gains a required `kind` so typecheck finds all five call sites. Outcomes `sent`, `failed`, `quota`: `ResendMailer` throws a typed error carrying Resend's `statusCode` and `name`, and a 429 or a `*_quota_exceeded` name is `quota`. The recording mailer wraps every real mailer (Resend and SMTP; not the console or memory ones). Rows older than 62 days are deleted by the poll after it counts | yes → ADR-092 |
| D566 | `usage-poll` is a new queue (`QUEUES.usagePoll`), hourly cron, singleton, one handler running ordered sources one at a time, each with a 10 s timeout and no retry inside the run. Each source writes `gobbit_usage_used{resource}`, `gobbit_usage_limit{resource}` and `gobbit_usage_success_timestamp{resource}`; a failed source keeps its old values and its timestamp ages | no |
| D567 | Sources: mail day and month (database); Cloudinary Admin API `usage` using the existing `CLOUDINARY_URL` credentials; OpenRouter `GET /api/v1/credits` with `OPENROUTER_MANAGEMENT_KEY`; model spend per day by feature from `llm_calls` (`embed_*` → embeddings, `ask` → ask, `extract*` → extraction) against `MODEL_DAILY_BUDGET_USD`; growth counts (users, decks, cards, waitlist). Public page views are out: no counter exists (checked: no views table or column in `packages/db/src/schema`) | no |
| D568 | The anonymous query budget lives in the **api** process memory (`query-budget.ts`), so its used/refused gauges are read there at scrape time, not by the worker poll | no |
| D569 | Public-host check: `post-deploy-check` asks `/metrics` and `/api/metrics` through the public host and fails if either answers `# HELP`; a unit test fails if `docker-compose.yml` has `ports:` under `api` or `worker` | no |

## Project Structure

### Documentation (this feature)

```text
specs/059-app-metrics/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/metrics.md
├── tasks.md              # /speckit-tasks
└── implementation-notes.md
```

### Source Code (repository root)

```text
apps/api/src/
├── metrics/                 # NEW registry.ts, server.ts, http-middleware.ts, job-metrics.ts, catalogue.ts (+ tests)
├── lib/decision-event.ts    # + counter hook (D563)
├── mail/                    # recording-mailer.ts (new), mailer.ts (+kind), create-mailer.ts, 5 call sites
├── repositories/            # mail-sends.repo.ts, usage.repo.ts (new)
├── services/usage-poll.service.ts   # NEW sources + gauges
├── services/notify.service.ts       # reminder lateness
├── jobs/queues.ts, jobs/usage-poll.ts, worker.ts, server.ts, app.ts, env.ts
packages/shared/src/usage-limits.ts  # default limits (subpath export)
packages/db/src/schema/mail-sends.ts, migrations/0038_mail_sends.sql + down/
infra/docker-compose.yml     # METRICS_PORT + limit vars in x-api-env
scripts/post-deploy-check*   # public-host probe (D569)
docs/design/metrics.md, docs/architecture.md (one line + ADR row), docs/adr.md, CHANGELOG.md, README env table
```

**Structure Decision**: all in `apps/api` plus one shared constants file and one table; no web or api-client change.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test |
|------------------|-------------|------|
| FR-001 / D561 / D569 no public metric | `docker-compose.yml`, Caddy has no route | `compose-no-ports.test.ts` (unit), `post-deploy-check` |
| FR-002 / D562 pattern labels only | `http-middleware.ts` | `http-middleware.test.ts` (unit): path with id gives pattern; unknown path gives `unmatched` |
| FR-003 / D564 queue gauges, lateness | `usage.repo.ts`, `job-metrics.ts`, `notify.service.ts` | `metrics.int.test.ts` (int); `job-metrics.test.ts` (unit) |
| FR-004 / D563 every decision counted | `decision-event.ts` | `decision-event.test.ts` (unit): counted, `reason` not a label, cap falls to `other` |
| FR-005 fixed label sets | `catalogue.ts` | `catalogue.test.ts` (unit) |
| FR-006 / D565 mail counted, restart-safe | `recording-mailer.ts`, `resend-mailer.ts` typed error, `mail_sends` CHECKs | `recording-mailer.test.ts` and `resend-mailer.test.ts` (unit): `quota` from status and name; `mail-sends.int.test.ts` (int): day/month counts by kind, no address column |
| FR-007–FR-009 / D566–D567 poll | `usage-poll.service.ts` | `usage-poll.service.test.ts` (unit, fake fetch): all ok; one fails keeps old value; unconfigured skipped |
| FR-010 bounded, safe-fetch | service | same unit file: timeout outcome; test asserts only `safe-fetch` is used |
| FR-012 off with no config | `metrics/server.ts`, env | `server.test.ts` (unit): unset port opens nothing |
| SC-003 series cap | registry | `series-cap.test.ts` (unit): every route and label at max stays under 3,500 (api) |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| A vendor usage call | `usage_poll.vendor` | ok, failed, timeout, not_configured · `http_<status>`, `network`, `parse` | jobId, `resource` | info; warn on failed, timeout | per instance on failed; count per resource | failed 2 runs in a row (warn) | `usage-poll.service.test.ts`, unit |
| The poll run | `usage_poll.run` | ok, partial, failed · `db` | jobId, counts of ok and failed sources | info; warn on partial, error on failed | success-timestamp age | no success for 3 h (warn), 6 h (page) | same file |
| A mail send | `mail.send` | sent, failed, quota · `provider_error`, `quota` | requestId or jobId, `kind` | info; warn on failed; error on quota | per instance on quota; rate of failed | any `quota` pages; day at 70 % warns, 90 % pages | `recording-mailer.test.ts`, unit; `mail-sends.int.test.ts`, int |
| A metric dropped to `other` (label cap) | none: the counter `gobbit_label_overflow_total{metric}` is itself the record | n/a | none | n/a | aggregate | any rise (warn) | `catalogue.test.ts`, unit |

The spec's Accountability table said "existing mail event, new outcome quota"; no mail decision event exists, so `mail.send` is new (corrected in the spec). Metrics reads and the middleware decide nothing about a person, so they write no event.

**Operator controls**: `RESEND_DAILY_LIMIT`, `RESEND_MONTHLY_LIMIT`, `CLOUDINARY_CREDITS_LIMIT`, `MODEL_DAILY_BUDGET_USD` (limits, defaults in `@gobbit/shared/usage-limits`), `METRICS_PORT` (on or off), `OPENROUTER_MANAGEMENT_KEY` (balance). A plan upgrade changes one value in Dokploy; the runbook line goes in `docs/design/metrics.md`.

## Rollout

- **Migrations**: `0038_mail_sends` (new table, reversible, no backfill; counts start empty, so the first day's mail gauge under-reports once). Renumber if 058 merges first.
- **Env / config**: six optional vars (approved 2026-12-05) in `envSchema`, `x-api-env` and the README env table; `METRICS_PORT=9464` set for `api` and `worker` in the deployed Compose file only; CHANGELOG entry (no Action required, everything is optional; K2 needs the port to scrape).
- **API client**: `pnpm api:openapi` not needed (no route change).
- **Deploy order**: normal CI → Dokploy. Metrics are inert until K2 (Alloy) scrapes. Local dev leaves `METRICS_PORT` unset.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Label cardinality blows the free series limit | M / H | Fixed sets, `other` fallback, `unmatched` route, series-cap test, overflow counter |
| Port published by mistake exposes counts | L / M | Compose test, post-deploy probe; counts hold no personal data |
| Middleware slows requests or throws | L / H | Swallow errors, histogram with ≤ 10 buckets, p50 measured in the int test |
| pg-boss table layout changes on upgrade | L / M | One query in `usage.repo.ts`, covered by the int test; fall back to pg-boss `getQueueStats` if the layout differs |
| Cloudinary or OpenRouter response shape changes | M / L | Parse defensively; `parse` failure is its own reason and keeps old gauges |
| Management key is powerful | L / M | Worker only, never logged or labelled; optional |
| Migration number clash with 058 | H / L | Renumber at merge |

## Settle before starting

- [ ] Maintainer agrees ADR-092 and the D561–D569 range; add the reservation to `specs/README.md`
- [ ] OpenRouter management key created in the OpenRouter dashboard and set in Dokploy (optional; the poll skips the call without it)

## Complexity Tracking

None.
