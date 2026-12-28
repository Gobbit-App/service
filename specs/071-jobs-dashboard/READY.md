STATUS: READY

# 071 Jobs dashboard — readiness

No unresolved CRITICAL or HIGH findings and no uncovered constrained fields. **Two new pipeline secret names need your approval before implementation** (decision 1).

## Decisions to check

1. **Two new secrets in the build pipeline.** `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN`, both optional. With neither, the automatic update is skipped. Merging this spec counts as approving the names.
2. **The token can also read what monitoring holds.** On the free plan the smallest role that can update the page can also read the numbers and shortened error lines. It is kept with the production deploy secrets, where only the main branch can use it; anyone who can merge can use it. It has no expiry and no regular rotation for now (your decision, 2026-12-28).
3. **The page and the alerts update with production, not on merge** (your decision, 2026-12-28). They always match the version that is running, also when an older version is deployed. Hand edits on the monitoring screen are overwritten at the next production deploy.
4. **Both new alerts are email only.** A job that is late or keeps failing does not ring the phone; late reminders still do, as today. A job and its retries count as one failure (your decision, 2026-12-28).
5. **How late is too late.** Every-minute jobs 15 minutes, 5 to 10 minute jobs 30, quarter-hourly 45, hourly 3 hours, daily 26 hours, weekly 8 days. Changing one needs a code change.
6. **Read only.** The page shows jobs; it cannot retry or cancel them.
7. **Production only.** Staging stays unmonitored.

## Deviations

1. **The two review tools the flow names were not available**, so the over-building and security reviews were done by hand. A later run with those tools may find more.
2. **The spec was written on the session's assigned branch**, not one named after the feature.
3. **Numbered 071**, because another open branch already uses 070.

No review findings were skipped.

## Other clarification assumptions

No new alert for heartbeats (the outside ping check covers them); the section goes on the existing page; monitoring history is 14 days; monitoring setup from 068 must be finished for the page to show data.

## Not confirmed yet

- The push needs a real Grafana account and token; only the alert rules were tried, on sample data.
- The status table's layout has not been tried on a live page.

## Constrained-Field Coverage (final analyze)

| Field | Tasks | Result |
|-------|-------|--------|
| `queue_status.last_success`, `.last_result`, `.failed`, `.failed_last_hour`, `.scheduled_since` | T001, T004–T007 | covered |
| `queue_status.overdue_after` | T001–T003, T006, T007 | covered |
| `queue_status.waiting` | T006, T011 | covered |
| `heartbeat.last_good` | T001, T008, T009 | covered |
| `push_settings.url`, `.token` | T019 | covered |

## Review stages

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 7 (1 HIGH, 3 MEDIUM, 3 LOW) | 7 | 0 |
| ponytail review (by hand) | 1 | 1 | 1 | 0 |
| security review (by hand) | 1 | 5 (1 MEDIUM, 4 LOW) | 5 | 0 |
| readiness | 1 | 0 | 0 | 0 |
