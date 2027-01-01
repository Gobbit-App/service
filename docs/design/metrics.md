# App metrics and usage poll (059)

Plan: [`specs/059-app-metrics`](../../specs/059-app-metrics/plan.md) · Decisions D561–D569 ·
[ADR-092](../adr.md)

Jobs dashboard: [`specs/071-jobs-dashboard`](../../specs/071-jobs-dashboard/plan.md) · Decisions D699–D707 ·
[ADR-103](../adr.md#adr-103-the-monitoring-page-and-rules-ship-with-the-production-deploy-d705-d706)

Each process (`api`, `worker`) keeps one in-memory `prom-client` registry and serves it on its own
internal `METRICS_PORT` (D561). The api middleware counts requests by route pattern (D562),
`decisionLogger.record` counts every decision event (D563), the worker wraps every queue handler and
reads queue depth at scrape time (D564), mail is recorded in `mail_sends` (D565), and an hourly
`usage-poll` job reads Cloudinary, OpenRouter and the database into gauges (D566, D567). The
anonymous query budget lives in the api process, so the api reports it (D568). Alloy (K2) scrapes
both ports.

**Who reads them** (068, ADR-101): on production only, the Alloy collector scrapes both ports once a minute and sends
the numbers to Grafana Cloud. The alert rules and the dashboard live in `infra/monitoring/` (`alerts.yml`,
`dashboard.json`), which the `monitoring-push` job applies after each production deploy (`push.sh`, ADR-103);
setup and runbook are in
[`infra/README.md`](../../infra/README.md#production-monitoring-068-adr-101).

**Still for later (K3)**: database internals (slow queries, connections), web-analytics and edge numbers, model
spend, response times, container restart loops, database backups, the monitoring service's own use, forecasts,
90-day growth, warnings compared with the usual rate, the label-overflow alert and the weekly-look checklist (K4).

Format: Prometheus text exposition, `GET /metrics` on `:$METRICS_PORT` of each process (api, worker).
No other path answers; no auth (network isolation). A name below is stable: renaming one breaks the
alerts and dashboard in `infra/monitoring/`.

## Exposure (D561, D569)

The deployed Compose file uses `expose`, never `ports`, for `api` and `worker`, and Caddy has no route
to the port. A unit test fails if `docker-compose.yml` has `ports:` under either service, and
`pnpm post-deploy-check` fails if `/metrics` or `/api/metrics` on the public host answers `# HELP`.
Local dev leaves `METRICS_PORT` unset, so nothing listens.

Format: Prometheus text exposition, `GET /metrics` on `:$METRICS_PORT` of each process (api, worker). No other path answers; no auth (network isolation). A name here is stable: renaming one breaks the alerts and dashboard in `infra/monitoring/`.

Labels come only from fixed sets. Anything outside a set is `other` and raises `gobbit_label_overflow_total{metric}`.

## Both processes

| Metric | Type | Labels | Notes |
|--------|------|--------|-------|
| `gobbit_decisions_total` | counter | `event`, `outcome` | one per decision event; no `reason` (D563) |
| `gobbit_label_overflow_total` | counter | `metric` | any rise means a label set was exceeded |
| `gobbit_build_info` | gauge = 1 | `commit`, `process` | `GIT_SHA` (`unknown` when unset); `process` is `api` or `worker` |

## api

| Metric | Type | Labels | Notes |
|--------|------|--------|-------|
| `gobbit_http_requests_total` | counter | `route`, `status_class` | `route` is the pattern, or `unmatched` (D562); class is `2xx`, `3xx`, `4xx`, `5xx` |
| `gobbit_http_request_duration_seconds` | histogram | `route` | buckets 0.025, 0.1, 0.25, 0.5, 1, 2.5 |
| (anonymous rate-limit refusals) | none new | none | counted by `gobbit_decisions_total{event="rate_limit.refused"}`; the task checks every anonymous limiter records that event. Limiter labels: `public`, `search`, `invite`, `landing`, `waitlist`, `report` (064: visitor reports) |
| `gobbit_public_page_cache_total` | counter | `result` | `hit`, `miss` |
| `gobbit_query_budget_used` / `gobbit_query_budget_limit` | gauge | `scope` | `global` only (per-IP would be an IP label); read at scrape from `query-budget` |
| `gobbit_query_budget_refused_total` | counter | `scope` | `ip`, `global` |
| `gobbit_misdirected_requests_total` | counter | none | requests whose `Host` is neither the main host nor an active deck domain (answered 421); no hostname label (062) |

## worker

| Metric | Type | Labels | Notes |
|--------|------|--------|-------|
| `gobbit_queue_depth` | gauge | `queue`, `state` | `created`, `retry`, `active`; scrape time (D564) |
| `gobbit_queue_oldest_age_seconds` | gauge | `queue` | oldest `created` job; 0 when empty |
| `gobbit_job_runs_total` | counter | `queue`, `result` | `ok`, `error` |
| `gobbit_job_duration_seconds` | histogram | `queue` | buckets 0.1, 0.5, 2, 10, 60 |
| `gobbit_job_last_success_timestamp_seconds` | gauge | `queue` | newest `completed_on` among completed jobs; absent when none (071) |
| `gobbit_job_last_result` | gauge | `queue` | newest finished job: 1 completed, 0 failed; absent when none (071) |
| `gobbit_job_failed` | gauge | `queue` | failed jobs (after the last retry; kept 7 days); 0 when none (071) |
| `gobbit_job_failed_last_hour` | gauge | `queue` | failed jobs with `completed_on` in the last hour; 0 when none (071) |
| `gobbit_job_scheduled_since_timestamp_seconds` | gauge | `queue` | when the schedule was created; absent when not scheduled (071) |
| `gobbit_job_overdue_after_seconds` | gauge | `queue` | allowed seconds without a success (D701); every cron queue, switched on or not; absent for on-demand queues (071) |
| `gobbit_heartbeat_last_success_timestamp_seconds` | gauge | none | unix seconds of the last good heartbeat tick; absent until the first (071) |
| `gobbit_reminder_lateness_seconds` | histogram | none | send time minus due time; buckets 10, 60, 180, 600, 900 |
| `gobbit_usage_used` | gauge | `resource` | see resources below |
| `gobbit_usage_limit` | gauge | `resource` | absent when the limit is unknown |
| `gobbit_usage_success_timestamp_seconds` | gauge | `resource` | last good reading; alert on age |
| `gobbit_usage_poll_last_run_timestamp_seconds` / `gobbit_usage_poll_last_success_timestamp_seconds` | gauge | none | FR-013 |
| `gobbit_usage_poll_calls_total` | counter | `resource`, `outcome` | `ok`, `failed`, `timeout`, `not_configured` |
| `gobbit_growth_total` | gauge | `kind` | `users`, `decks`, `cards`, `waitlist` |
| `gobbit_mail_sent` | gauge | `kind`, `window` | sent mails by kind; `window` is `day` or `month` (UTC); the same totals feed `mail_day` and `mail_month` below |
| `gobbit_deck_domains` | gauge | `status` | custom deck domains by `pending`, `active`, `failed`; scrape time (062) |
| `gobbit_deck_domain_oldest_seconds` | gauge | `status` | age of the oldest domain since `status_changed_at`; `status` is `pending` or `failed`; 0 when none (062) |

### `resource` values

`mail_day`, `mail_month` (database; totals over all kinds, limits from env), `cloudinary_credits`, `cloudinary_storage_bytes`, `cloudinary_bandwidth_bytes`, `cloudinary_transformations`, `model_spend_usd_day` (used; limit = `MODEL_DAILY_BUDGET_USD`), `openrouter_balance_usd`.

Queues are the `QUEUES` constants; mail kinds are the `mail_sends.kind` set; model-spend features (`embeddings`, `ask`, `extraction`) are an extra label `feature` on `model_spend_usd_day` only.

## Decision events added (also in plan.md Accountability)

`usage_poll.vendor` (`resource`), `usage_poll.run`, `mail.send` (`kind`).

The second step (072) adds `auth.second_step`, `auth.second_step_change`, `auth.second_step_gate` and
`auth.second_step_reset`, counted in `gobbit_decisions_total` with no new metric.

## Env (all optional)

| Name | Purpose | Default |
|------|---------|---------|
| `METRICS_PORT` | port of the metrics listener; unset means none | unset (Compose sets 9464) |
| `RESEND_DAILY_LIMIT` | mail day limit for the gauge | 100 |
| `RESEND_MONTHLY_LIMIT` | mail month limit | 3000 |
| `CLOUDINARY_CREDITS_LIMIT` | credits per month when the API gives none | 25 |
| `MODEL_DAILY_BUDGET_USD` | daily model budget for the "percent used" gauge | unset (no limit gauge) |
| `OPENROUTER_MANAGEMENT_KEY` | read the credit balance | unset (call skipped) |

## Jobs (071)

- **Source** (D699): the worker reads pg-boss's own `job` and `schedule` tables at scrape time, filtered to the app's queue names, so the numbers survive a restart. Aggregates only; job `data` and `output` are never selected.
- **History** (D700): pg-boss deletes a finished job after 7 days, so the page and the alerts read the last success as `max_over_time(...[14d])`.
- **Allowed time** (D701): `QUEUE_OVERDUE_AFTER_SECONDS` in `jobs/queues.ts`, exported as a gauge so the page and the alert use one number. Changing one is a code change.
- **Alerts** (both warn, email only): `JobOverdue` (D702), a queue scheduled longer than its allowed time with no success within it, for 10 minutes; `reminder-sweep` is left to `RemindersStuck`. `JobFailing` (D703), 3 or more jobs failed in the last hour, or a scheduled queue whose last finished job failed, for 15 minutes. A job and its retries count as one failure.
- **Heartbeat** (D704): both processes set the gauge on a good tick. No alert of its own: the outside ping check covers it.
- **Page** (D707): a "Jobs" row on the `gobbit-production` dashboard with a status table per queue, runs by result, p95 duration, waiting jobs and heartbeat age. Read only: no retry or cancel.

## Runbook: limit variables

- A plan upgrade changes one value in Dokploy and a redeploy: `RESEND_DAILY_LIMIT` (default 100), `RESEND_MONTHLY_LIMIT` (3000), `CLOUDINARY_CREDITS_LIMIT` (25, used only when the Admin API gives none), `MODEL_DAILY_BUDGET_USD` (unset: no limit gauge, so no "percent used").
- `OPENROUTER_MANAGEMENT_KEY` enables the credit balance; without it that call is skipped (`not_configured`) and daily model spend still works from `llm_calls`. The key is read in the worker only and never logged or used as a label.
- `METRICS_PORT` turns the listener on (Compose sets 9464 for `api` and `worker`); K2 needs it to scrape.
- The mail count starts empty at deploy, so the mail gauges under-report for the first day.
- Alerts (`infra/monitoring/alerts.yml`, 068): any `quota` mail outcome pages; the mail day, mail month and Cloudinary credits above 70 % warn and above 90 % page; no successful `usage-poll` for 3 h warns and 6 h pages. A warning on any rise of `gobbit_label_overflow_total` is still for K3.
- Second step (072): any `auth.second_step` `unreadable` pages (`SecondStepUnreadable`); any `auth.second_step_reset` `reset` warns (`SecondStepReset`). Both are described in `infra/README.md` § Second step.

## Deviations from the plan

- Resend quotas (checked at resend.com/docs/knowledge-base/account-quotas-and-limits): the daily quota is a UTC calendar day, resetting at midnight UTC, so UTC day counts match. The monthly quota follows the account's billing cycle, which is not guaranteed to start on the 1st; the UTC calendar month is an approximation of it, so the monthly gauge may differ near cycle boundaries (D565 follow-up if it matters).
- Resend counts each To/CC/BCC recipient and each received email against the quotas; we count one row per send attempt, so the gauges can under-count multi-recipient sends (our mails have one recipient).
- A retried reminder may count twice (idempotency key drops the duplicate at the provider); accepted, an over-count only warns early.
- Query budget (T016, D568): the budget is DB-backed (`rate_limit_counters`), not in api memory. `gobbit_query_budget_used{scope="global"}` is a per-process count of global units granted in the current hourly window, so it resets on restart and covers one instance. A true value needs a read-only `peek` in `rate-limits.repo.ts` (shortcut comment in `query-budget.ts`).
- Worker wiring (T018): `boss.work` is patched once in `worker.ts` so every handler, including those registered inside sweeps, runs under `withJobMetrics`; no call site changed. `initMetrics` runs before the patch (T020).
- Limiter events (T015): the anonymous limiters now record `rate_limit.refused` through `rateLimitRefusal` with buckets `public_read` (public pages, `/s/invite`, `/invites/preview`, landing GETs) and `public_search`; `waitlist` and the landing POST already did. The hook is the new optional `onRefused` on `publicRateLimit`.
- Route label (T013): Hono resets the matched route after `next()`, so the label is the last non-`ALL` entry of `matchedRoutes(c)`; refusals by `csrf` or `bodyLimits` before any route count as `unmatched` (class is still exact).
- Correlation id (T030, T042): `mail.send` carries the request id (job id for reminders) through an optional `MailMessage.requestId` that no mailer sends or stores; a message without one falls back to a per-process boot id.
- `safe-fetch` (T032b, not in tasks.md): `createSafeJsonFetch` gained an optional `init.headers` (Cloudinary Basic, OpenRouter Bearer). Headers go on the first hop only, CR/LF is refused, `host`, `user-agent` and `accept` cannot be overridden.
- Poll sources (T032): five sources (`mail_day`, `cloudinary_credits`, `openrouter_balance_usd`, `model_spend_usd_day`, `growth`); `not_configured` counts as neither ok nor failed; the last-success gauge is set unless the whole run failed; the service is created once per process.
- Tests: `mail-sends.int.test.ts` got a `beforeEach` table reset (shared database per file); migration tests that pinned `0038` as the latest now expect `0039_mail_sends`.
- Singleton (T033): no `singletonKey` on `boss.work`; like the sibling sweeps, `usage-poll` relies on the queue's `singleton` policy plus `boss.schedule` (keyed by queue name), so a restart does not queue a second run. With metrics off the worker unschedules it.

## Deviations from the 071 plan

- Run counters start at 0 for each worked queue, so the first run after a restart is counted (not in the plan).
- Known limit: the p95 duration panel cannot read above the top histogram bucket, 60 s.
- The panels have not yet been seen in a real Grafana.
