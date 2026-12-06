# Contract: metrics exposed

Format: Prometheus text exposition, `GET /metrics` on `:$METRICS_PORT` of each process (api, worker). No other path answers; no auth (network isolation). A name here is stable: renaming one breaks K3 dashboards and alerts.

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
| (anonymous rate-limit refusals) | none new | none | counted by `gobbit_decisions_total{event="rate_limit.refused"}`; the task checks every anonymous limiter records that event |
| `gobbit_public_page_cache_total` | counter | `result` | `hit`, `miss` |
| `gobbit_query_budget_used` / `gobbit_query_budget_limit` | gauge | `scope` | `global` only (per-IP would be an IP label); read at scrape from `query-budget` |
| `gobbit_query_budget_refused_total` | counter | `scope` | `ip`, `global` |

## worker

| Metric | Type | Labels | Notes |
|--------|------|--------|-------|
| `gobbit_queue_depth` | gauge | `queue`, `state` | `created`, `retry`, `active`; scrape time (D564) |
| `gobbit_queue_oldest_age_seconds` | gauge | `queue` | oldest `created` job; 0 when empty |
| `gobbit_job_runs_total` | counter | `queue`, `result` | `ok`, `error` |
| `gobbit_job_duration_seconds` | histogram | `queue` | buckets 0.1, 0.5, 2, 10, 60 |
| `gobbit_reminder_lateness_seconds` | histogram | none | send time minus due time; buckets 10, 60, 180, 600, 900 |
| `gobbit_usage_used` | gauge | `resource` | see resources below |
| `gobbit_usage_limit` | gauge | `resource` | absent when the limit is unknown |
| `gobbit_usage_success_timestamp_seconds` | gauge | `resource` | last good reading; alert on age |
| `gobbit_usage_poll_last_run_timestamp_seconds` / `..._last_success_timestamp_seconds` | gauge | none | FR-013 |
| `gobbit_usage_poll_calls_total` | counter | `resource`, `outcome` | `ok`, `failed`, `timeout`, `not_configured` |
| `gobbit_growth_total` | gauge | `kind` | `users`, `decks`, `cards`, `waitlist` |
| `gobbit_mail_sent` | gauge | `kind`, `window` | sent mails by kind; `window` is `day` or `month` (UTC); the same totals feed `mail_day` and `mail_month` below |

### `resource` values

`mail_day`, `mail_month` (database; totals over all kinds, limits from env), `cloudinary_credits`, `cloudinary_storage_bytes`, `cloudinary_bandwidth_bytes`, `cloudinary_transformations`, `model_spend_usd_day` (used; limit = `MODEL_DAILY_BUDGET_USD`), `openrouter_balance_usd`.

Queues are the `QUEUES` constants; mail kinds are the `mail_sends.kind` set; model-spend features (`embeddings`, `ask`, `extraction`) are an extra label `feature` on `model_spend_usd_day` only.

## Decision events added (also in plan.md Accountability)

`usage_poll.vendor` (`resource`), `usage_poll.run`, `mail.send` (`kind`).

## Env (approved 2026-12-05, all optional)

| Name | Purpose | Default |
|------|---------|---------|
| `METRICS_PORT` | port of the metrics listener; unset means none | unset (Compose sets 9464) |
| `RESEND_DAILY_LIMIT` | mail day limit for the gauge | 100 |
| `RESEND_MONTHLY_LIMIT` | mail month limit | 3000 |
| `CLOUDINARY_CREDITS_LIMIT` | credits per month when the API gives none | 25 |
| `MODEL_DAILY_BUDGET_USD` | daily model budget for the "percent used" gauge | unset (no limit gauge) |
| `OPENROUTER_MANAGEMENT_KEY` | read the credit balance | unset (call skipped) |
