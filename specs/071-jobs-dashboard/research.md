# Research: Jobs dashboard

Decisions D699–D707 continue the project series (D696–D698 are taken by 070). ADR-103 (ADR-102 is taken by 070).

## D699 — Job state is read from the queue's own tables at scrape time

The worker already reads `pgboss.job` for queue depth (D564). The same repository adds one grouped query over `pgboss.job` (per queue: newest `completed_on` of a completed job, state of the newest finished job, count of `failed`, and count of `failed` in the last hour) and one over `pgboss.schedule` (`created_on`, unchanged by the upsert that `boss.schedule` runs at each start). Both filter to the app's queue names, so pg-boss's internal queues never count as label overflow. Never selects `data` or `output`.

Rejected: run counters only (reset at every restart); a run-history table (a migration and writes for what pg-boss already stores).

## D700 — History covers pg-boss's 7-day deletion

pg-boss 12.37 deletes a finished job 7 days after `completed_on` (`deletion_seconds` default). A weekly job's success row can vanish just before its next run, so the page and alerts read `max_over_time(...[14d])` (the free plan keeps 14 days).

## D701 — Allowed time is a constant beside the queue names

`QUEUE_OVERDUE_AFTER_SECONDS` in `jobs/queues.ts`, exported as a gauge, so the page and the alert use one number and a test ties it to the cron list. Not an env var: it shapes no user's experience. Rejected: thresholds written into PromQL (repeated in two files per queue).

## D702 — Overdue is "scheduled long enough and no success in that time"

`(time() - scheduled_since) > overdue_after unless (time() - max_over_time(last_success[14d])) <= overdue_after`. A never-run job is covered; a switched-off job has no `scheduled_since`; absent metrics produce no result.

## D703 — Failing

3 or more jobs that ended as `failed` in the last hour, or a scheduled queue whose last finished job is `failed`. pg-boss sets `failed` and `completed_on` only when no retry is left (before that the row is `retry` with no `completed_on`), so a job and its retries count once, as the maintainer asked. The count comes from the table (`gobbit_job_failed_last_hour`), so a restart does not reset it. `reminder-sweep` is excluded from `JobOverdue` only.

Rejected: `gobbit_job_runs_total{result="error"}`, which counts every try, so one bad share (1 try, 2 retries) would alert; the change of `gobbit_job_failed` over an hour, which the 7-day deletion skews.

## D704 — Heartbeat gauge

Both processes set `gobbit_heartbeat_last_success_timestamp_seconds` when `reportHeartbeat` returns true. No alert: the outside ping check (D342) already raises one.

## D705 — Push with the production deploy

A `monitoring-push` job in `deploy-production.yml`, after `deploy`: checks out the deployed commit and runs its `push.sh` with the token on stdin. The page and rules therefore always match the running app, also after deploying an older commit, and a renamed or removed number cannot blind or falsely fire a rule while production waits for a deploy. No path filter: the push is idempotent (068 FR-014). Decided by the maintainer on 2026-12-28.

Rejected: pushing on merge from `ci.yml` (rules run ahead of the app); a step inside the `deploy` job (a refused push would record the deployment as failed, and the post-deploy check installs third-party packages there).

## D706 — Credential

A Grafana service account token with the smallest role that can write dashboards and alert rules (Editor on the free plan, which can also read the stored numbers and shortened logs). Stored only as a secret of the existing `Production` environment (limited to `main`), so no new environment is needed. No expiry and no regular rotation for now (maintainer, 2026-12-28; may be tightened later); the runbook says how to replace a leaked one: delete it in the service account, create another, update the secret. Anyone who can merge to `main` can change what the job runs: accepted, as for the deploy secrets. The address is a secret too, so it is masked in public logs, and `push.sh` prints no response body when `CI` is set (a commit from before this feature still prints it; it never holds the token).

## D707 — Page layout

A "Jobs" row on `gobbit-production`: a status table (instant queries merged by `queue`), then runs by result, p95 duration, waiting jobs and heartbeat age. No second dashboard, so `push.sh` keeps its two calls.
