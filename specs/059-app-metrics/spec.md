# Feature Specification: App metrics and usage poll

**Feature Branch**: `059-app-metrics`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "K1: a `/metrics` endpoint on `api` and `worker` that only the Compose network can reach (its own port, never routed by Caddy); counters and histograms for requests, 5xx, latency per route pattern, anonymous rate-limit refusals, public page cache hits, queue depth, oldest job, failures and duration, reminder lateness, and decision-event counters from `decisionLogger`; an hourly `usage-poll` worker job that reads vendor usage APIs and database counts into gauges; limit env vars (proposed, not added); each vendor call is its own decision event so a failing poll is itself visible. E2E tier: none."

Roadmap: [`community-go-list.md`](../../community-go-list.md) K1 (Track K, stage 4); `PLAN.md` Phase 11.2. It is the app side of monitoring: the collector (K2), dashboard and alerts (K3) read what this feature exposes. Builds on the decision events of constitution VIII (ADR-060) and the existing worker jobs.

## Background

Track K's aim is to see each limit coming before people feel it. Alloy (K2) can scrape host, container and Postgres numbers by itself, but the numbers that matter most to this app live inside it: how many requests fail, how long the queues are, how often a budget refuses someone, how many mails went out today against a cap of 100. Today those exist only as log lines or not at all.

This feature makes the app say those numbers, in a form a collector reads, and adds an hourly job that asks the vendors (and the database) how much of each free plan is used. It changes nothing a member or visitor sees.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The operator can read live app health (Priority: P1)

The operator (or the collector acting for them) reads the app's numbers from inside the Compose network: requests and 5xx per route pattern, latency, anonymous rate-limit refusals, public page cache hits, and, from the worker, queue depth, oldest waiting job, failures, job duration and how late reminders go out.

**Why this priority**: the API and Jobs rows of the Track K table, and the "is anything biting" top of the dashboard, need nothing else. It is the MVP.

**Independent Test**: start the stack, make a few requests (one failing, one rate-limited), run a job, then read the metrics from another container on the Compose network. The counts match what was done; the same address from the public host answers nothing.

**Acceptance Scenarios**:

1. **Given** the stack is running, **When** a container on the Compose network reads the api's metrics, **Then** it gets request counts, 5xx counts and latency buckets labelled by route pattern, never by path.
2. **Given** the same stack, **When** the public host (through Caddy) is asked for the metrics address, **Then** it gets the app's ordinary not-found answer and no metric.
3. **Given** the worker is running, **When** its metrics are read, **Then** they show depth, oldest waiting age, failures and duration per queue, and reminder lateness.
4. **Given** an anonymous request is refused by the rate limiter or the query budget, **When** the metrics are read, **Then** a refusal counter has risen.
5. **Given** the metrics port is busy or never scraped, **When** the main API does its normal work, **Then** nothing about it changes: metrics never block or fail a request.

---

### User Story 2 - Decisions are countable (Priority: P2)

Every decision event of constitution VIII (waitlist refusals, ingest drops, budget refusals, spend-guard skips and the rest) also raises a counter by event name and outcome, so a rise in refusals can alert without anyone reading logs.

**Why this priority**: it gives the decision events "somewhere to be watched and alerted" (Track K), but a dashboard is useful without it.

**Independent Test**: trigger one waitlist refusal and one ingest drop; the counter for each event and outcome rises by one, with no person, deck, address or IP in any label.

**Acceptance Scenarios**:

1. **Given** any decision event is written, **When** the metrics are read, **Then** a counter for its event and outcome rose by one.
2. **Given** a new decision event is added later with no metrics work, **When** it is written, **Then** it is counted too (the counting hangs off the shared logger, not off each call site).

---

### User Story 3 - Limits and growth show as gauges (Priority: P2)

Once an hour the worker reads how much of each limited resource is used and the database counts, and holds them as gauges: mails sent today and this month (by kind), image storage credits, bandwidth and transformations, model spend per day by feature and the model account balance, and users, decks, cards and waitlist size. The anonymous query budget lives in the api's memory, so the api (not the poll) exposes it when it is read. Each limit is a setting, so a plan upgrade changes one value and a "percent used" reading follows.

**Why this priority**: the Headroom and Growth rows of the dashboard, and the worst-case alert (the mail cap stops sign-in), depend on it.

**Independent Test**: run the poll against fake vendor answers; the gauges show the fake values and the limits. Make one vendor answer fail; its gauge keeps its last value, its age grows and a decision event records the failure.

**Acceptance Scenarios**:

1. **Given** the poll runs, **When** every vendor answers, **Then** each limited resource has a "used" and a "limit" gauge and the database counts are current.
2. **Given** one vendor call fails or times out, **When** the poll finishes, **Then** the other gauges still update, the failed one keeps its last good value with its age visible, and a decision event for that call, with outcome and reason, is written.
3. **Given** a vendor's key is not configured (an optional integration, constitution VII), **When** the poll runs, **Then** that vendor is skipped with one "not configured" decision event per run, never an error.
4. **Given** the worker restarts, **When** the next hour comes, **Then** the poll runs once, not twice, and a restart does not reset a day's or month's mail count (taken from the database, not from memory).

---

### Edge Cases

- A scrape arrives while the poll is mid-run: each gauge always holds one whole reading (this hour's or the last good one), and its own age gauge says which; a scrape may mix this hour's and last hour's readings across resources.
- A request matches no route (an unknown path): it counts under one fixed "unmatched" label, so a scanner cannot create endless series.
- A decision event name or queue name outside the catalogue counts under "other", never as a new label value (series stay under the free limit).
- The metrics port is published to the host by mistake: the deployed Compose file does not publish it, and a check fails if it does.
- The poll's own failure (database down) writes its decision event, and the next hour retries.
- Metrics on the api and on the worker use the same names where they mean the same thing, so a dashboard needs no per-process rewriting.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `api` and `worker` MUST each serve their metrics on a separate internal-only port, never routed by Caddy or published by the deployed Compose file; the public host MUST NOT answer a metric.
- **FR-002**: The api MUST count requests, 5xx and latency per route pattern (never per path), plus anonymous rate-limit refusals (through the decision-event counter of FR-004), public page cache hits and misses, and the anonymous query budget used and refused (read from the api's memory when the metrics are read).
- **FR-003**: The worker MUST expose, per queue, depth, oldest waiting job age, failures and run duration, and reminder lateness (send time minus due time).
- **FR-004**: Every decision event MUST also raise a counter by event and outcome, hung off the shared decision logger so new events are counted without further work.
- **FR-005**: Label values MUST come from fixed sets (route patterns, queue names, catalogue event names, mail kinds, feature names); anything else MUST fall into one "other" value. No deck, user, address or IP is ever a label (constitution IV).
- **FR-006**: Mail sends MUST be counted by kind and outcome, with the day and month totals by kind read from the database so a restart loses nothing; a send refused for quota MUST be its own outcome, recognised from the provider's own status and error name.
- **FR-007**: An hourly `usage-poll` job MUST read, for each limited resource, how much is used and, where the vendor reports it, the limit, and hold both as gauges. Sources: our own mail record (Resend's usage API only once it leaves beta), Cloudinary (credits, storage, bandwidth, transformations), OpenRouter (balance) and our own model-spend estimate per day by feature.
- **FR-008**: The same job MUST read database counts into gauges: users, decks, cards and waitlist size. Public page views are left out: no counter of them exists in the database, and Umami is not read (Assumptions).
- **FR-009**: Each vendor call MUST be its own decision event (outcome ok, failed, timeout, not_configured; reason on failure). A failed call MUST keep that gauge's last good value and expose its age, and MUST NOT stop the other calls.
- **FR-010**: Vendor calls MUST be bounded (timeout, no retries within a run) and made only through the existing safe outbound fetch; secrets are never logged or used as labels.
- **FR-011**: Limits MUST be settings with defaults equal to the free-plan limits, so "percent used" changes with one value. New settings are proposed under Assumptions and need the maintainer's approval before they are added (constitution VII).
- **FR-012**: With no scrape and no vendor keys, the app MUST behave as today: metrics never fail a request, the poll skips what is not configured, and local development and the e2e stack need no new setting.
- **FR-013**: The poll's last run and last success MUST themselves be gauges, so a stalled poll is visible.

### Key Entities

- **Metric**: a named counter, histogram or gauge with fixed-set labels, held in memory by each process and read from its internal port.
- **Usage reading**: one vendor or database measurement (used, limit, age of the reading) held as gauges by the worker.
- **Decision event**: the existing record of constitution VIII; here it also feeds a counter.

## Accountability (constitution VIII)

| Decision | Event | Outcomes | Watched by |
|---|---|---|---|
| A vendor usage call | `usage_poll.vendor` | ok, failed, timeout, not_configured | its own counter; failing two runs in a row warns (K3) |
| The poll run itself | `usage_poll.run` | ok, partial, failed | last-success age gauge |
| A mail send | `mail.send` (new; no mail event exists today) | sent, failed, quota | the mail row of the Track K table (page at 90 %, and on any `quota`) |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every signal in the API, Jobs, Decisions, Growth, Mail, Images and Model-spend rows of the Track K table can be read from the app's metrics, with no row left needing log parsing.
- **SC-002**: With metrics on, the median request is no more than 5 % slower and a read of either process finishes in under 1 second.
- **SC-003**: In normal use the api holds under 2,000 series and the worker under 600 (a share of Grafana's free 10,000, which Alloy's own series also use), and a test that counts series with every route and label at its maximum fails above 3,500 for the api.
- **SC-004**: Asking for the metrics through the public host returns no metric in 100 % of checks, including after a deploy (post-deploy check).
- **SC-005**: When any one vendor is down, 100 % of the other gauges still update that hour and the failed call is visible within one poll.
- **SC-006**: A plan upgrade needs one value changed and no code or dashboard edit.

## Assumptions

- E2E tier: none, since nothing user-facing changes. Coverage is unit tests (labels, catalogue fallback), an integration test (api, worker and poll with fake vendors) and the post-deploy check for SC-004.
- Out of scope: the collector (Alloy, K2), the Postgres exporter, the dashboard and alerts (K3), R2 backup size, Umami usage and Cloudflare analytics.
- A metrics library (`prom-client`) is the one new dependency; the plan checks it against constitution IX.
- **Env vars, approved by the maintainer on 2026-12-05 (constitution VII; the plan adds them)**, each optional with a free-plan default: `METRICS_PORT` (off unless set; set in the deployed Compose file), `RESEND_DAILY_LIMIT` (100), `RESEND_MONTHLY_LIMIT` (3000), `CLOUDINARY_CREDITS_LIMIT` (25), `MODEL_DAILY_BUDGET_USD`, `OPENROUTER_MANAGEMENT_KEY` (balance; the call is skipped when absent). Existing Cloudinary and OpenRouter keys are reused where they already allow the call. Each addition gets a `CHANGELOG.md` entry.
- Mail counts come from our own database record; the spec does not depend on Resend's usage API. No such record exists today, so this feature adds a small one (kind, outcome, time; no address). The first day after deploy under-reports once.
- Public page views are not part of this feature: no counter exists in the database and Umami is not read. The Growth row shows users, decks, cards and waitlist; page views come with a later change that records them.
- The metrics port is not authenticated: network isolation is the control, as the Track K design states.
