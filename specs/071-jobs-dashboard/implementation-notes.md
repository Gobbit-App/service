# 071 implementation notes

## Assumptions (unattended run)

- `checklists/monitoring.md` is reviewer-owned and its items are open: implementation went ahead (READY.md is `STATUS: READY`), and nothing in the file was ticked.
- T025 (by hand, maintainer) stays open.
- The 068 setup box in plan.md ("Settle before starting") affects only live data, not the code.

## Decisions

## Deviations

- Run counters (`gobbit_job_runs_total`) start at 0 for both results of each worked queue, so `increase()` counts the first run after a restart (FR-004). Not in the plan.
- The p95 duration panel cannot read above the top histogram bucket (60 s). Known limit, unchanged.
- The new panels have not been seen in a real Grafana.

## Close-out

- Converge: Converged (no tasks appended).
- Ponytail review: one finding, fixed (a promtool test for the table's Scheduled and Overdue expressions in `monitoring.int.test.ts`).
- The zeroed run counters were checked against `RemindersStuck`, the one alert on them: a stuck sweep still fires (`increase` of 0).
- Checks: lint, format, typecheck, unit and integration pass; e2e: none. Nothing has run against a real Grafana or in GitHub Actions.
