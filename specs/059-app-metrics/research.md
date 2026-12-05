# Research: App metrics and usage poll

Decisions use D561–D569 (see plan.md).

## R1. Metrics library

- **Decision**: add `prom-client` (the one new dependency).
- **Rationale**: it is the standard Prometheus client for Node; Alloy scrapes its text format directly. It gives counters, gauges, histograms, label handling and exposition, and `collect()` callbacks for scrape-time gauges (queue depth). Hand-writing the text format means owning escaping, histogram buckets and `_sum`/`_count` rules, which is more code and more bugs than the dependency.
- **Alternatives**: hand-written exposition (rejected, above); OpenTelemetry SDK (heavier, `@opentelemetry/api` is only a dev dependency here, and Alloy has no need of OTLP); push to Grafana Cloud directly from the app (couples the app to a vendor, loses the Compose-network-only rule).
- **Checked first (constitution IX)**: no metrics code in the repo; no installed dependency exposes Prometheus text; Node's standard library has `perf_hooks` for timing but no exposition format.

## R2. Where the metrics are served

- **Decision**: a separate `node:http` listener per process on `METRICS_PORT`, `GET /metrics` only; unset means no listener (D561).
- **Rationale**: the spec requires "its own port, never routed by Caddy". The worker has no HTTP server today, so it needs one anyway; using the same tiny server in both keeps the names and behaviour equal. Caddy only forwards `/api` and `/s`, and the main app has no `/metrics` route, so the public host cannot reach it even if the port were published.
- **Alternatives**: a `/metrics` route on the main Hono app with a Caddy block (one forgotten rule from public; rejected); a bearer token on that route (a secret to rotate for no gain inside the network).

## R3. Route pattern label

- **Decision**: Hono's matched route path after `next()`; no match is `unmatched` (D562).
- **Rationale**: it gives `/decks/:id/items` rather than a real id, so cardinality equals the number of routes (about 200). Public HTML pages and `/s` routes use the same call.
- **Alternatives**: the OpenAPI operation id (misses non-OpenAPI routes such as `/p/*`); the raw path with ids stripped by regex (fragile).

## R4. Mail record

- **Decision**: a `mail_sends(kind, outcome, created_at)` table written by a recording mailer around the real mailer (D565).
- **Rationale**: the spec assumed an existing record; there is none. The cap that stops sign-in is the worst limit in Track K, and an in-memory counter resets on every deploy, so the day total would silently restart at zero. Resend's usage API is in beta and not relied on. No address or hash is stored: kind and outcome are enough for the counts.
- **Alternatives**: in-memory counter plus Grafana's `increase()` (loses data on restart and cannot show the day total from a cold start); counting `mail.send` log lines in Loki (log retention and parsing, off the app).
- **Retention**: delete rows older than 62 days at the end of the poll; the month needs 31 days and growth trends are read from Grafana.

## R5. Queue depth and oldest age

- **Decision**: one grouped query over pg-boss's job table at scrape time (D564), cached for 10 s so a fast scraper does not repeat it.
- **Rationale**: pg-boss already stores state and `created_on` per job; no second source of truth. Failures and duration come from wrapping the handlers, since pg-boss keeps no duration history we can scrape.
- **Alternatives**: `boss.getQueueStats()` per queue (one call per queue, thirteen queues, each a query); counting in handlers only (cannot see jobs that never start).

## R6. Vendor APIs

- **Cloudinary**: Admin API `GET /v1_1/<cloud>/usage` with the existing `CLOUDINARY_URL` credentials; returns credits used and limit, storage, bandwidth and transformations. Documented, stable. Reused credentials, no new variable.
- **OpenRouter**: `GET /api/v1/credits` returns `total_credits` and `total_usage`; needs a management key (`OPENROUTER_MANAGEMENT_KEY`). Without it the balance gauge is absent and daily spend still works from `llm_calls`.
- **Resend**: not polled; our own `mail_sends` count is the source (usage API in beta).
- **Both calls** go through `safe-fetch` with a 10 s timeout and no in-run retry; the next hour is the retry.

## R7. Decision counter without touching call sites

- **Decision**: increment inside `decisionLogger.record` (D563).
- **Rationale**: every service already records through it; hooking once counts every present and future event. Labels are `event` and `outcome`; `reason` is excluded because reasons are free-form strings. A cap of 200 distinct event names guards the series budget.

## R8. Series budget

Series are created only when a route is hit. Worst case if every route were hit, api: request counter = routes × 3 status classes, latency histogram = routes × 8 series (5 buckets, +Inf, sum, count); with about 200 routes that is about 2,200, plus decisions (about 150 events × 4 outcomes = 600) and a few dozen others. So the budget is **2,000 series for the api and 600 for the worker** in normal use (about 60 routes hit), and Grafana's free 10,000 is shared with Alloy's host, container and Postgres series. `series-cap.test.ts` counts the real maximum from the registered routes and fails above 3,500 for the api (the all-routes worst case); if the app ever gets near it, the histogram drops the route label for public pages first. SC-003 in the spec is adjusted to match.
