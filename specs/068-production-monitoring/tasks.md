---

description: "Tasks for 068 Production monitoring"
---

# Tasks: Production monitoring

**Input**: Design documents from `specs/068-production-monitoring/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: the five settings are approved (2026-12-26, plan § Approved settings); re-check D677–D686 and ADR-101 against main.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task or a quickstart step below.

**E2E tier**: none, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US3 from spec.md
- **[Tier]**: `[unit]` `infra/**/*.test.ts`, `[int]` `infra/**/*.int.test.ts` (Docker)
- Tasks marked **by hand** are done by the maintainer after the merge; they do not block the PR.

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: numbers and safe log lines leave the server; the app and the deploy cannot be hurt by it.

- [X] T001 [P] Copy contracts/config.alloy to infra/monitoring/config.alloy unchanged. It implements data-model.md `log_line.service`, data-model.md `log_line.level`, data-model.md `log_line.component`, data-model.md `log_line.event`, data-model.md `log_line.outcome`, data-model.md `log_line.reason`, data-model.md `log_line.msg`, data-model.md `log_line.requestId`, data-model.md `log_line.jobId`, data-model.md `log_line.status`, data-model.md `log_line.errType` and data-model.md `log_line.errCode` (FR-001, FR-005, FR-006).
- [X] T002 infra/docker-compose.production.yml: service `alloy`, volume `alloy`, and `logging: !override` with `driver: journald` on `api` and `worker`, exactly as contracts/deploy.md § Service (D678–D680, D686; FR-002, FR-003, FR-004). Depends on T001.
- [X] T003 [P] infra/production-deploy.sh: the separate, time-limited step of contracts/deploy.md § Deploy step (FR-002, FR-003). Reuse the `compose` function.
- [X] T004 [P] vitest.config.ts: add `infra` to the integration project's `include`; .github/workflows/ci.yml: add the Alloy and Prometheus images, same tags as the tests, to the list of images pulled before the tests.
- [X] T005 [unit] infra/monitoring/monitoring.test.ts, Compose part, line-based like apps/api/src/metrics/compose-no-ports.test.ts: `alloy` has the profile, the pinned digest, the memory limit, dropped capabilities and a read-only file system; its only mounts are the three listed; no Docker socket, `ports` or `expose`; its environment is only the five settings. Depends on T002.
- [X] T006 [unit] infra/production-deploy.test.ts: with fake `docker`, `git`, `flock` and `timeout` first on `PATH`: no token, no collector call; token, collector started after the app; collector fails, exit 0 with the warning; collector hits the time limit, exit 0 with the warning; app fails, exit 1 and no collector call (FR-002, FR-003, SC-004). Depends on T003.
- [X] T007 [int] infra/monitoring/monitoring.int.test.ts: (a) `alloy validate` accepts infra/monitoring/config.alloy; (b) the log filter gives exactly the output of contracts/log-filter.md for its input, using the shipped `safe` block (FR-005, FR-006, FR-007, FR-016); (c) `docker compose config` of both production files shows `journald` without options on `api` and `worker` (D679). Use the pinned image from the Compose file. Depends on T002, T004.

**Checkpoint**: a deploy with or without a token behaves as specified, and no planted value leaves.

---

## Phase 2: User Story 1 - Told when production breaks (Priority: P1) 🎯 MVP

**Goal**: failures reach the maintainer's phone or email within minutes.

**Independent Test**: quickstart C1, C2, and lowering one limit from C3.

- [X] T008 [P] [US1] Copy contracts/alerts.yml to infra/monitoring/alerts.yml and contracts/alerts.test.yml to infra/monitoring/alerts.test.yml, unchanged. They follow data-model.md `alert_rule.name`, data-model.md `alert_rule.severity`, data-model.md `alert_rule.summary` and data-model.md `alert_rule.expr` (FR-009, FR-012). The file holds all fourteen rules, so it also delivers the rules of US2.
- [X] T009 [P] [US1] infra/monitoring/push.sh as contracts/deploy.md § Push script, for the rules and the page (FR-014). The page's file arrives with T014; until then the test uses a stand-in.
- [X] T010 [US1] [int] infra/monitoring/monitoring.int.test.ts: `promtool check rules` and `promtool test rules` pass in the pinned `prom/prometheus` image; every rule name appears in alerts.test.yml (FR-009, FR-012, FR-015). Depends on T007, T008.
- [X] T011 [US1] [unit] infra/monitoring/monitoring.test.ts: every rule obeys data-model.md `alert_rule.name`, data-model.md `alert_rule.severity`, data-model.md `alert_rule.summary` and data-model.md `alert_rule.expr`; with a fake `curl`, push.sh sends the documented requests, never has the token in its arguments or output, refuses `http://`, follows no redirect, and exits 1 on an error answer (FR-014). docs/design/metrics.md shortens one name to `..._last_success_timestamp_seconds`; write `gobbit_usage_poll_last_success_timestamp_seconds` in full there, or the check on `alert_rule.expr` fails. Depends on T005, T008, T009.

**Checkpoint**: the rules are proven and can be pushed.

---

## Phase 3: User Story 2 - Told before a limit is reached (Priority: P1)

**Goal**: early email, then a phone message, for disk, memory, mail and images.

**Independent Test**: lower each limit in a scratch copy (quickstart C3).

- [X] T012 [US2] infra/README.md § Monitoring: the runbook (FR-008, FR-010, FR-011, FR-017): setup with the journald check first, contact points and routing, the outside check, pushing, changing a limit, firing each alert once, turning off (remove the container by hand), replacing a leaked token, finding a full line by its reference, and for each of the fourteen rules what to do first. Also § Production: reinstall the deploy script. Take the steps from quickstart.md; it stays short and points here.
- [X] T013 [US2] [unit] infra/monitoring/monitoring.test.ts: every rule name in alerts.yml has an entry in infra/README.md (FR-017). Depends on T011, T012.

**Checkpoint**: each message has a next step.

---

## Phase 4: User Story 3 - See where the problem is on one page (Priority: P2)

**Goal**: one page answers "is it up, what is closest to its limit, is work piling up, what failed last".

**Independent Test**: open the page on a phone.

- [X] T014 [US3] infra/monitoring/dashboard.json: the four rows of data-model.md § dashboard, with its fixed id, range and thresholds; data sources by their ids `grafanacloud-prom` and `grafanacloud-logs` (FR-013).
- [X] T015 [US3] [unit] infra/monitoring/monitoring.test.ts: dashboard.json has the fixed id, and every `gobbit_*` metric in it and in alerts.yml is listed in docs/design/metrics.md (FR-013). The check on metric names is the one of T011, extended to the page. Depends on T013, T014.

**Checkpoint**: all three stories are ready to push.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T016 [P] docs/adr.md: ADR-101 (D677–D679: hosted service, separate step, journald and allow-list) plus one row in docs/architecture.md, which stays under 250 lines.
- [X] T017 docs/design/metrics.md (after T011, same file; who reads the metrics, where the rules live, what is still for K3), docs/design/deployment.md (the collector, the step, journald), docs/design/api-conventions.md § Decision events (the line "until a monitoring backend exists") and docs/design/privacy.md (Grafana Cloud as a processor in the EU, what it receives, 14 days; the notice of E7a must name it) (FR-008).
- [X] T018 [P] README.md environment table and CHANGELOG.md: the five optional settings, and **Action required** before the next production deploy: the journald check.
- [X] T019 [P] community-go-list.md (K2, K3, K5 and E8 rows, items and tracking log, with what is left for later) and PLAN.md Phase 11 item 2.
- [X] T020 `pnpm typecheck && pnpm lint && pnpm format`, `pnpm test:unit` and the infra integration test pass; `/speckit-converge` and `/ponytail:ponytail-review` are clean; deviations go to implementation-notes.md and docs/design/deployment.md.
- [ ] T021 **By hand**, before the merge is deployed: quickstart B1 in specs/068-production-monitoring/quickstart.md.
- [ ] T022 **By hand**, after the deploy: quickstart B2–B6, C and D in specs/068-production-monitoring/quickstart.md (FR-010, FR-011, SC-001–SC-006); record the results in community-go-list.md.

---

## Dependencies & Execution Order

- Phase 1 blocks everything. US1 comes next. US2 needs the rules of T008. The page of US3 (T014) needs only Phase 1; its test (T015) follows T013.
- monitoring.test.ts is edited by T005, T011, T013 and T015, and monitoring.int.test.ts by T007 and T010: one after the other.

## Parallel Example

```text
Phase 1: T001, T003 and T004 together, then T002, then T005, T006 and T007
US1:     T008 and T009 together
Polish:  T016, T018 and T019 together
```

## Implementation Strategy

- **MVP**: Phases 1 and 2. It already carries all rules; US2 adds the runbook and US3 the page.
- One PR for the whole feature: small, and the parts are only useful together.

## Phase 6: Convergence

- [X] T023 [int] infra/monitoring/monitoring.int.test.ts: assert the shipped config.alloy scrapes `api:9464` as `gobbit-api` and `worker:9464` as `gobbit-worker` per plan: traceability FR-001 (partial)
