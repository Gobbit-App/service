# Implementation Plan: Production monitoring

**Branch**: `068-production-monitoring` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 11 item 2, `community-go-list.md` Track K (K2, K3, K5)

**Input**: Feature specification from `/specs/068-production-monitoring/spec.md`

## Summary

One Grafana Alloy container on the production server sends the metrics that 059 already exposes, the server's own numbers and a strict allow-list of log fields to Grafana Cloud. Fourteen tested alert rules and one dashboard live in `infra/monitoring/` and are pushed with one script. No app code, no database change.

## Starting point

main @ `255416b`; production is live on plain Docker Compose (ADR-099). 059 serves metrics on `api:9464` and `worker:9464`, reachable only inside the Compose network (ADR-092). Healthchecks.io watches both processes (ADR-074). Nothing reads the metrics yet.

## Technical Context

**Language/Version**: Compose YAML, Alloy configuration, PromQL, Bash; TypeScript for tests

**Primary Dependencies**: `grafana/alloy` container (new; research D677, D686). `prom/prometheus` image in tests only. No npm package.

**Storage**: none in the app. A named volume for the collector's position and unsent numbers.

**Testing**: Vitest unit; Vitest integration with containers (`promtool`, Alloy)

**E2E tier**: none — no UI, no member flow, nothing on the public origin changes. The parts no test can reach (accounts, phone messages, the server's journal) are in quickstart parts B–D.

**UI reference**: none — no app UI. The dashboard is a Grafana page.

**Past bugs**: none found for Compose, deploy or metrics in `docs/bugs/log/`.

**Target Platform**: the production server (Linux, systemd, Docker Compose)

**Project Type**: infrastructure in the existing monorepo

**Performance Goals**: one reading a minute; the collector stays under 256 MB (about 50 MB measured)

**Constraints**: free plan; public repository; a fault never reaches the app or the deploy

**Scale/Scope**: one server, five containers, about 2,500 series

## Constitution Check

| Principle | How this plan complies (or "N/A") |
|-----------|-----------------------------------|
| I. Layered API | N/A, no app code |
| II. One source of truth for contracts | Metric names stay in `docs/design/metrics.md`; a test ties the rules and the dashboard to it |
| III. Invariants live in the database | N/A |
| IV. Private by default | Allow-list for log lines, tested with planted values; EU region; write-only token; no published port. Alloy's outbound traffic is not the app's, so `safe-fetch` does not apply |
| V. Tests at the right tier | Unit and integration; e2e none, reason above; traceability below |
| VI. Lean, offline-first web | N/A |
| VII. Simple, optional, deployable | Off without a token; started after the app. Five new env vars, approved, below |
| VIII. Accountable by default | No new decision about a person; the existing events become watched, see Accountability |
| IX. Reuse before writing | 059 metrics, 5-line deploy step, Grafana's own endpoint and outside check; table in research.md |
| X. One UI system | N/A |

Re-checked after design: no open gate; the settings under VII are approved.

**Pruned** (considered, not required by the spec): Terraform; a separate metrics and logs token; an Alloy healthcheck; a CI job that pushes rules; a Postgres exporter; a label-overflow alert (metrics.md planned it for K3; it points at a coding slip, not at an outage); per-queue thresholds; a staging collector.

## Approved settings

Constitution VII. All optional, empty by default, only in `/opt/gobbit/.env` on the production server. Approved by the maintainer on 2026-12-26.

| Name | Purpose |
|---|---|
| `GRAFANA_METRICS_URL` | address metrics are sent to |
| `GRAFANA_METRICS_USER` | account number for metrics |
| `GRAFANA_LOGS_URL` | address log lines are sent to |
| `GRAFANA_LOGS_USER` | account number for logs |
| `GRAFANA_CLOUD_TOKEN` | secret, can only add metrics and logs; also the on switch |

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D677 | Alloy to Grafana Cloud as the one place; Healthchecks.io stays independent | ADR-101 |
| D678 | Started in its own step after the app; cannot fail a deploy | in ADR-101 |
| D679 | `api` and `worker` log to journald; an allow-list decides what leaves | in ADR-101 |
| D680 | Server numbers without a host mount | no |
| D681 | Rules in Prometheus format, tested with `promtool`, pushed through the import endpoint | no |
| D682 | Dashboard as JSON with a fixed id | no |
| D683 | Two severities; contact points and routing by hand | no |
| D684 | Rules handle counters that start missing | no |
| D685 | Five optional settings, production only | no |
| D686 | Image pinned by digest, read-only, no capabilities, 256 MB | no |

## Project Structure

### Documentation (this feature)

```text
specs/068-production-monitoring/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/
│   ├── alerts.yml         # the 14 rules, ready to copy
│   ├── alerts.test.yml    # promtool tests, passing
│   ├── config.alloy       # the collector configuration, validated
│   ├── log-filter.md      # input lines and expected output
│   └── deploy.md          # service, deploy step, push script
└── checklists/
```

### Source Code (repository root)

```text
infra/
├── docker-compose.production.yml      # service alloy, volume, journald for api and worker
├── production-deploy.sh               # the separate step
├── production-deploy.test.ts          # + the step's outcomes
├── README.md                          # settings, runbook
└── monitoring/                        # new
    ├── config.alloy
    ├── alerts.yml
    ├── alerts.test.yml
    ├── dashboard.json
    ├── push.sh
    ├── monitoring.test.ts             # unit: Compose shape, metric names, push script
    └── monitoring.int.test.ts         # containers: rules, configuration, log filter, merged Compose
vitest.config.ts                       # integration project also includes infra
.github/workflows/ci.yml               # test images pulled first
CHANGELOG.md, README.md, docs/adr.md, docs/architecture.md
docs/design/{metrics,deployment,privacy,api-conventions}.md, community-go-list.md, specs/README.md
```

**Structure Decision**: everything runs next to the app, so it stays in `infra/`; no package changes.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|---|---|---|
| FR-001 what is collected | `config.alloy` | configuration valid, both targets present: `monitoring.int.test.ts`, int; arrival of numbers and log lines: quickstart B4 |
| FR-002 off without settings | profile, deploy step | no token, no collector: `production-deploy.test.ts`, unit |
| FR-003 cannot fail a deploy or starve the app | deploy step, `mem_limit` | failing and hanging collector, exit 0: `production-deploy.test.ts`, unit; limit: `monitoring.test.ts`, unit |
| FR-004 boxed in | Compose service | no ports, no socket, only the listed mounts: `monitoring.test.ts`, unit |
| FR-005, FR-006, FR-016 what leaves | `safe` block | planted values: `monitoring.int.test.ts`, int |
| FR-007 full line stays, findable | journald | reference kept: same test; on the server: quickstart |
| FR-008 EU, named processor | setup, docs | quickstart B2 |
| FR-009, FR-012, FR-015 alerts and quiet | `alerts.yml` | `promtool` run: `monitoring.int.test.ts`, int; severities: `monitoring.test.ts`, unit |
| FR-010, FR-011 delivery | Grafana routing | quickstart B5, C |
| FR-013 page | `dashboard.json` | known metrics, fixed id: `monitoring.test.ts`, unit; look on a phone: quickstart |
| FR-014 one repeatable command | `push.sh` | requests, token never in arguments, https only: `monitoring.test.ts`, unit; twice: quickstart B6 |
| FR-017 runbook | `infra/README.md` | every rule name has an entry: `monitoring.test.ts`, unit |
| D679 overlay keeps no json-file options | Compose `!override` | merged file: `monitoring.int.test.ts`, int |

## Accountability

The feature makes no decision about a person, their content or their experience, so it adds no event. Dropping a log line from what is sent is not such a decision: the full record stays on the server. It starts watching events that exist:

| Decision | Event / audit row | Outcomes · reasons | Fields | Level | Watched | Alert threshold (default) | Test |
|---|---|---|---|---|---|---|---|
| Mail refused by the provider's quota | `mail.send` (059) | quota | counter labels only | warn | single event | any → page | `alerts.test.yml`, int |
| Refusals: rate limits, sign-in, sign-in links, waitlist and every other refused decision | every event with outcome `refused`, and `auth.*` with `failed` | refused, failed | `event` label only | as today | count in an hour, by event | more than 50 → warn | `alerts.test.yml`, int |
| Reading vendor usage | `usage_poll.run` (059) | ok, failed | gauge, no person | info | age of last success | 3 h warn, 6 h page | `alerts.test.yml`, int |

**Operator controls**: alert limits are values in `alerts.yml`, changed by editing the file and running the push script, with no deploy. They shape the maintainer's messages, not a member's experience, so they are not env vars. The limits that members feel keep their env vars (059).

## Rollout

- **Migrations**: none
- **Env / config**: the five above; `CHANGELOG.md`, README env table, `infra/README.md`
- **API client**: no
- **Deploy order / flags**: check journald on the server first (quickstart B1), because `api` and `worker` change their log driver with this merge, token or not. Reinstall the deploy script. Push the rules only after two hours of numbers. Production deploys stay manual.

## Risks

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| The server has no journald, so `api` and `worker` do not start | L / H | checked before the deploy (B1); rollback = deploy the previous commit |
| A field leaks through the filter | L / H | allow-list, planted-value test, one-week check (D) |
| The import endpoint or the outside check is missing on the free plan | L / M | seen in setup before anything depends on it; `mimirtool`, or a separate uptime service (D681) |
| A stopped quota poll makes limits look fine | M / M | two rules on the age of the reading |
| False messages make people ignore real ones | M / M | restart and low-traffic tests; the refusal limit is email only and reviewed after two weeks; SC-005 watched for two weeks |
| Going back to a commit from before this feature removes the collector | L / L | "numbers stopped" phone message; the next newer deploy starts it again |
| Grafana Cloud is down | L / M | Healthchecks.io still alarms |

## Settle before starting

- [x] The maintainer approves the five settings (2026-12-26)
- [ ] journald check on the server (quickstart B1), before the deploy, not before the code
- [ ] Re-check ADR-101 and D677–D686 against main

## Complexity Tracking

No violations.
