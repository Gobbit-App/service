STATUS: IMPLEMENTED

# 068 Production monitoring — readiness

The maintainer approved the five new settings and all the decisions below on 2026-12-26. There are no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

## Decisions to check

All were approved by the maintainer on 2026-12-26, including the refusal limit of 50 an hour.

1. **A hosted service holds the numbers.** Production's numbers and shortened error lines go to Grafana Cloud's free plan, stored in the EU for 14 days. The privacy notice names it. Members notice nothing.
2. **Very little of each log line leaves the server.** Only warnings and errors from the app itself, and only a fixed list of harmless fields. The full line stays on the server, so finding out exactly what happened still means looking there.
3. **The app's own logs move to the server's system log.** This happens with the first deploy after the merge, even if monitoring is never switched on. If the server had no system log the app would not start, so one quick check comes before that deploy.
4. **Two levels of urgency.** The phone rings when something is broken now, or when numbers stop arriving and the other alerts are blind. Email comes when a limit is getting close.
5. **One failed request never rings the phone.** It takes at least five failures and more than 5% of all requests within five minutes. Refused requests do not count. With little traffic, a small problem shows only on the page.
6. **Monitoring can never stop a deploy.** If it fails to start, the site still goes live, and a phone message says numbers stopped arriving.
7. **Refused requests get their own email** (added at the maintainer's request). More than 50 refusals of one kind in an hour, such as wrong passwords or too many requests, can mean misuse or an attack. The limit is a starting guess, reviewed after two weeks. The email says what kind, not who.
8. **The public privacy notice now names Grafana Cloud.** `main` added the notice after this was specified, so one sentence was added under "Companies that help us run it". It shows on every server, including before monitoring is set up. Check the wording (added at the merge; not yet approved).

## Deviations

1. **Logs come from two parts of the system, not all five.** The go-list said all of them. The database, web server and tunnel write personal data and sign-in links into their logs, so those stay on the server.
2. **A smaller first set than the go-list's K3.** Database details, web analytics and edge numbers, model spend, response times, container restart loops, the monitoring service's own use, forecasts, 90-day growth, warnings compared with the usual rate, and the weekly-look checklist come later.
3. **No warning for missing backups yet.** It ships with the backups themselves.
4. **One planned warning is left out.** It would have pointed at a coding slip in the numbers, not at a problem people feel.

No review findings were skipped.

## Resolved questions

1. **Five new optional settings on the production server: approved by the maintainer on 2026-12-26.** They are empty by default, and empty means no monitoring.

   | Name | Purpose |
   |---|---|
   | `GRAFANA_METRICS_URL` | where numbers are sent |
   | `GRAFANA_METRICS_USER` | account number for numbers |
   | `GRAFANA_LOGS_URL` | where log lines are sent |
   | `GRAFANA_LOGS_USER` | account number for log lines |
   | `GRAFANA_CLOUD_TOKEN` | secret; can only add data, can read nothing; also the on switch |

## Other clarification assumptions (spec.md § Clarifications, all `(assumed)`)

7. Production only, not staging.
8. Phone messages use the channel the existing ping check uses, if Grafana supports it, otherwise Telegram or Pushover.
9. The existing ping check stays as an independent alarm.
10. Limits are changed in a file and applied with one command, without a deploy.

## Not confirmed yet

These need the real account or server, and are checked during setup:

- the free plan accepts the alert rules the way the plan sends them (there is a fallback);
- the server keeps a system log the app can write to;
- log lines travel from the server to Grafana; only the filter itself was tested, with sample lines;
- messages reach the phone.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `log_line.service`, `.level`, `.component`, `.event`, `.outcome`, `.reason`, `.msg`, `.requestId`, `.jobId`, `.status`, `.errType`, `.errCode` | T001 | covered, consistent |
| `alert_rule.name`, `.severity`, `.summary`, `.expr` | T008 | covered, consistent |

16 of 16 fields covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 7 (3 MEDIUM, 4 LOW) | 7 | 0 |
| ponytail-review | 2 | 1 (nice to have) | 1 | 0 |
| security-audit | 2 | 6 (1 MEDIUM, 5 LOW) | 6 | 0 |
| readiness (final analyze) | 1 | 4 (2 MEDIUM, 2 LOW) | 4 | 0 |

`checklists/monitoring.md`: all 25 items are ticked, on the maintainer's approval of the spec (2026-12-26).

## Next step

Merge the PR, then implement.
