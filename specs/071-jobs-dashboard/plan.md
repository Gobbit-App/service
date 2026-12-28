# Implementation Plan: Jobs dashboard

**Branch**: `071-jobs-dashboard` (spec written on the session branch) | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md) | **Roadmap**: `community-go-list.md` Track K (after K2/K3 core, 068)

## Summary

Six new worker gauges read from pg-boss tables, one heartbeat gauge, a Jobs row on the existing dashboard, two email alerts, and a job in the production deploy workflow that runs `push.sh` after a successful deploy.

## Starting point

`main` after 068 (production monitoring). `infra/monitoring/{alerts.yml,dashboard.json,push.sh}` exist; 059 gives queue depth, oldest age, run counters and durations. No migration.

## Technical Context

**Language/Version**: TypeScript on Node ≥ 22; PromQL; Grafana dashboard JSON; GitHub Actions

**Primary Dependencies**: `prom-client`, pg-boss 12, Drizzle (all installed). Nothing new.

**Storage**: none new (reads `pgboss.job`, `pgboss.schedule`)

**Testing**: Vitest unit and integration (Testcontainers, promtool)

**E2E tier**: none — no app UI or member flow

**UI reference**: none — no app UI; dashboard panels copy the existing "Work" row

**Past bugs**: none found for monitoring or jobs that this touches (`reminder-mail-main-origin` concerns links, not job state)

**Constraints**: labels only from fixed sets (ADR-092); no job data leaves the server

## Constitution Check

| Principle | How this plan complies |
|-----------|------------------------|
| I | SQL stays in `usage.repo`; gauges in `metrics/` |
| II | N/A: no DTO or route |
| III | N/A: no schema change |
| IV | Aggregates only; never selects job data or output |
| V | Unit + int; e2e none |
| VI | N/A |
| VII | No app env var. Two pipeline secrets, optional, **need approval** (below) |
| VIII | No decision about a person (table below) |
| IX | Reuses `queueStats`, `registerQueueGauges`, `push.sh`, `reportHeartbeat` |
| X | N/A |

### Needs approval

| Name | Purpose | Default | Required |
|------|---------|---------|----------|
| `GRAFANA_URL` (CI secret) | Grafana address for the push | empty | optional |
| `GRAFANA_PUSH_TOKEN` (CI secret) | write dashboard and rules | empty | optional |

Implementation starts only after the maintainer approves the names.

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D699 | State from pg-boss tables at scrape time | no |
| D700 | 14-day history over 7-day job deletion | no |
| D701 | Allowed times as code constants | no |
| D702 | Overdue expression | no |
| D703 | Failing expression | no |
| D704 | Heartbeat gauge, no alert | no |
| D705 | Push with the production deploy | yes → ADR-103 |
| D706 | Token scope and storage | in ADR-103 |
| D707 | Jobs row on the existing page | no |

## Project Structure

```text
apps/api/src/jobs/queues.ts              # QUEUE_OVERDUE_AFTER_SECONDS
apps/api/src/repositories/usage.repo.ts  # jobStatus()
apps/api/src/metrics/job-metrics.ts      # registerJobStatusGauges, heartbeat gauge
apps/api/src/{worker,server}.ts          # wiring
apps/api/test/                           # int test
infra/monitoring/                        # alerts.yml, alerts.test.yml, dashboard.json, push.sh, monitoring.test.ts
.github/workflows/deploy-production.yml   # monitoring-push
docs/, infra/README.md, README.md, CHANGELOG.md, community-go-list.md, CLAUDE.md
```

## Invariant → test traceability

| Rule | Enforced in | Test |
|------|-------------|------|
| FR-001 row per queue | dashboard | `monitoring.test.ts` |
| FR-002 survives restart | repo reads tables | int |
| FR-003 allowed times | `queues.ts` | unit |
| FR-004/005 panels | dashboard | `monitoring.test.ts` |
| FR-006–008 alerts | `alerts.yml` | `alerts.test.yml` (promtool) |
| FR-009 no job data | repo selects aggregates; fixed labels | int + unit |
| FR-010/011 push | `deploy-production.yml`, `push.sh` | `monitoring.test.ts` |
| FR-012 runbook rows | `infra/README.md` | existing runbook test |

## Accountability

None: the feature reads system state and decides nothing about a person, their content or experience. The push is an operator action recorded by the CI run (who deployed, commit, time, result).

**Operator controls**: allowed times in `jobs/queues.ts`, alert counts in `alerts.yml`; runbook in `infra/README.md`.

## Rollout

- Migrations: none. Env: none for the app; two CI secrets. API client: no.
- Order: merge, then the manual production deploy, which also pushes the rules and the page.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| pg-boss upgrade changes table columns | L / M | int test runs against real tables |
| Leaked push token reads shortened logs and numbers | L / M | environment secret, main only; delete and replace it if leaked (no expiry for now, accepted) |
| Table query on a large job table | L / L | filtered aggregate, shares the 10 s cache |

## Settle before starting

- [ ] Approve `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN`
- [ ] 068 T021/T022 done, else the page has no data
