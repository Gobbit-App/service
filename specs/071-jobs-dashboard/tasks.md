---
description: "Tasks for the jobs dashboard"
---

# Tasks: Jobs dashboard

**Input**: `specs/071-jobs-dashboard/` (plan, spec, research, data-model, contracts, quickstart)

**Before T001**: the maintainer has approved `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN` (plan.md "Needs approval").

## Phase 1: Foundational

- [ ] T001 List the new metrics in the tables of docs/design/metrics.md (data-model.md queue_status.last_success, queue_status.last_result, queue_status.failed, queue_status.failed_last_hour, queue_status.scheduled_since, queue_status.overdue_after, heartbeat.last_good)
- [ ] T002 [unit] In apps/api/src/jobs/queues.test.ts: every `*_CRON` scheduled queue has an allowed time longer than its cron period, on-demand queues have none (data-model.md queue_status.overdue_after)
- [ ] T003 `QUEUE_OVERDUE_AFTER_SECONDS` in apps/api/src/jobs/queues.ts (data-model.md "Allowed times")

## Phase 2: User Story 1 — every job's state (P1) 🎯 MVP

- [ ] T004 [US1] [int] apps/api/test/job-status.int.test.ts against real pg-boss tables: completed, failed, retry and never-run queues; a job that fails all its tries counts once and only after the last; a failure older than an hour leaves `failed_last_hour`; re-scheduling keeps `scheduled_since`; an internal queue is absent and raises no label overflow; no job data selected (data-model.md queue_status.last_success, queue_status.last_result, queue_status.failed, queue_status.failed_last_hour, queue_status.scheduled_since)
- [ ] T005 [US1] `jobStatus()` in apps/api/src/repositories/usage.repo.ts, cached like `queueStats` (research.md D699, D703; data-model.md queue_status.last_success, queue_status.last_result, queue_status.failed, queue_status.failed_last_hour, queue_status.scheduled_since)
- [ ] T006 [US1] [unit] apps/api/src/metrics/job-metrics-gauges.test.ts: the six status gauges, absent/zero rules, a failed load keeps the previous values (data-model.md queue_status.last_success, queue_status.last_result, queue_status.failed, queue_status.failed_last_hour, queue_status.scheduled_since, queue_status.overdue_after, queue_status.waiting)
- [ ] T007 [US1] `registerJobStatusGauges` in apps/api/src/metrics/job-metrics.ts, wired in apps/api/src/worker.ts (data-model.md queue_status.last_success, queue_status.last_result, queue_status.failed, queue_status.failed_last_hour, queue_status.scheduled_since, queue_status.overdue_after)
- [ ] T008 [US1] [unit] heartbeat gauge test in apps/api/src/metrics/job-metrics-gauges.test.ts (data-model.md heartbeat.last_good)
- [ ] T009 [US1] Heartbeat gauge set on a good tick in apps/api/src/worker.ts and apps/api/src/server.ts (data-model.md heartbeat.last_good)
- [ ] T010 [US1] [unit] infra/monitoring/monitoring.test.ts: the "Jobs" row has a status table with the six columns of FR-001 and a heartbeat panel
- [ ] T011 [US1] "Jobs" row, status table and heartbeat panel in infra/monitoring/dashboard.json (research.md D700, D707; on demand and switched off told apart; data-model.md queue_status.waiting, "Row kinds")

## Phase 3: User Story 2 — told when a job stops or fails (P1)

- [ ] T012 [US2] [unit][int] infra/monitoring/alerts.test.yml and monitoring.test.ts: `JobOverdue` and `JobFailing` fire (late, never run, 3 failed jobs in an hour, last result failed) and stay quiet (healthy, 3 error runs of one retried job, restart, switched off, weekly success older than 7 days, new metrics absent, `reminder-sweep`)
- [ ] T013 [US2] Add the two rules from specs/071-jobs-dashboard/contracts/alerts.yml to infra/monitoring/alerts.yml
- [ ] T014 [US2] Runbook rows for `JobOverdue` and `JobFailing` in infra/README.md § Production monitoring

## Phase 4: User Story 3 — load over time (P2)

- [ ] T015 [US3] [unit] infra/monitoring/monitoring.test.ts: the Jobs row has runs-by-result, p95 duration and waiting panels
- [ ] T016 [US3] Those panels in infra/monitoring/dashboard.json

## Phase 5: User Story 4 — push with the production deploy (P2)

- [ ] T017 [US4] [unit] infra/monitoring/monitoring.test.ts: the `monitoring-push` job in deploy-production.yml matches contracts/ci-push.md, and ci.yml never runs `push.sh`; with `CI` set a refused push prints no body; existing push cases run with `CI` empty
- [ ] T018 [US4] `push.sh` hides the response body when `CI` is set, in infra/monitoring/push.sh
- [ ] T019 [US4] `monitoring-push` job and the `deploy` job's `sha` output in .github/workflows/deploy-production.yml (contracts/ci-push.md; data-model.md push_settings.url, push_settings.token)
- [ ] T020 [US4] Setup and turn-off of the push, replacing a leaked token, and what the token can read, in infra/README.md (the by-hand `push.sh` section stays for first setup and limit tests); CHANGELOG.md entry for the two secrets; README.md

## Phase 6: Close-out

- [ ] T021 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int` (e2e: none)
- [ ] T022 [P] docs/design/metrics.md detail and "Deviations"; docs/adr.md ADR-103 (D705, D706); docs/architecture.md index row; one line in the CLAUDE.md Metrics rule (dashboard and rules push with the production deploy)
- [ ] T023 [P] community-go-list.md Tracking entry for Track K
- [ ] T024 `/speckit-converge` and `/ponytail:ponytail-review` are clean
- [ ] T025 **By hand**, maintainer: specs/071-jobs-dashboard/quickstart.md "By hand" (SC-001–SC-005)

## Dependencies

T001–T003 first; US1 before US2 and US3 (metrics); US4 independent. Tests before implementation in each story.
