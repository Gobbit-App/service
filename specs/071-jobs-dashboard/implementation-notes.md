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

- Converge: Converged, no tasks appended. FR-001 to FR-012, the acceptance scenarios and edge cases, D699 to D707, the constitution (1.9.0) and T001 to T023 checked; 0 missing, partial, contradicting or unrequested (the zeroed counters are listed under Deviations).
- Ponytail review: one finding, fixed (a promtool test for the table's Scheduled and Overdue expressions in `monitoring.int.test.ts`).
- The zeroed run counters feed `RemindersStuck`: two promtool cases added (a counter flat at 0 fires, one climbing from 0 stays quiet).
- pg-boss job retention is not overridden anywhere, so the 7-day default that D700 assumes holds.
- Worker started once against a throwaway Postgres and scraped: the status gauges (19 queues), the run counters at 0 and the heartbeat are exported. The API process was not started.
- Checks: lint, format, typecheck, unit and integration pass; e2e: none. Nothing has run against a real Grafana or in GitHub Actions.
