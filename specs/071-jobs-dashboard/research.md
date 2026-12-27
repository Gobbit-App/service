# Research: Jobs dashboard

Decisions D699–D707 continue the project series (D696–D698 are taken by 070). ADR-103 (ADR-102 is taken by 070).

## D699 — Job state is read from the queue's own tables at scrape time

The worker already reads `pgboss.job` for queue depth (D564). The same repository adds one grouped query over `pgboss.job` (per queue: newest `completed_on` of a completed job, state of the newest finished job, count of `failed`) and one over `pgboss.schedule` (`created_on`, unchanged by the upsert that `boss.schedule` runs at each start). Both filter to the app's queue names, so pg-boss's internal queues never count as label overflow. Never selects `data` or `output`.

Rejected: run counters only (reset at every restart); a run-history table (a migration and writes for what pg-boss already stores).

## D700 — History covers pg-boss's 7-day deletion

pg-boss 12.37 deletes a finished job 7 days after `completed_on` (`deletion_seconds` default). A weekly job's success row can vanish just before its next run, so the page and alerts read `max_over_time(...[14d])` (the free plan keeps 14 days).

## D701 — Allowed time is a constant beside the queue names

`QUEUE_OVERDUE_AFTER_SECONDS` in `jobs/queues.ts`, exported as a gauge, so the page and the alert use one number and a test ties it to the cron list. Not an env var: it shapes no user's experience. Rejected: thresholds written into PromQL (repeated in two files per queue).

## D702 — Overdue is "scheduled long enough and no success in that time"

`(time() - scheduled_since) > overdue_after unless (time() - max_over_time(last_success[14d])) <= overdue_after`. A never-run job is covered; a switched-off job has no `scheduled_since`; absent metrics produce no result.

## D703 — Failing

3 or more error runs in an hour (with the "total since it appeared" half that `RefusalsHigh` uses, because a counter's first increment is invisible to `increase`), or a scheduled queue whose last finished job is `failed`. `reminder-sweep` is excluded from `JobOverdue` only.

## D704 — Heartbeat gauge

Both processes set `gobbit_heartbeat_last_success_timestamp_seconds` when `reportHeartbeat` returns true. No alert: the outside ping check (D342) already raises one.

## D705 — Push from CI on main

A `monitoring-push` job in `ci.yml`: `needs: [test, e2e]`, main only, environment `Monitoring` (branch-limited to `main`), runs the existing `push.sh` with the token on stdin. No path filter: the push is idempotent (068 FR-014). Not needed by `image` or `deploy`. Rejected: pushing from `deploy-production.yml` (the maintainer asked for merge; new rules are quiet against an older app, D702); a separate workflow (would not wait for tests).

## D706 — Credential

A Grafana service account token with the smallest role that can write dashboards and alert rules (Editor on the free plan, which can also read the stored numbers and shortened logs). Stored only as an environment secret, with an expiry; rotation in the runbook. Anyone who can merge to `main` can change what the job runs: accepted, as for the deploy secrets. The address is a secret too, so it is masked in public logs, and `push.sh` prints no response body when `CI` is set.

## D707 — Page layout

A "Jobs" row on `gobbit-production`: a status table (instant queries merged by `queue`), then runs by result, p95 duration, waiting jobs and heartbeat age. No second dashboard, so `push.sh` keeps its two calls.
