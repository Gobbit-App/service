# 068 Implementation notes

Unattended run.

## Decisions the plan did not make

- Tests use `prom/prometheus:v3.17.0` for `promtool` (the contracts name no tag).
- `config.alloy` scrapes port 9464; a server that overrides `METRICS_PORT` would lose the app numbers. Left as the contract has it (`MetricsMissing` would report it).
- T021 and T022 are the maintainer's, after the merge; they stay unticked.

## Checked at converge

- `reason` leaves the server unchanged. Every value that reaches it today is a fixed code from a typed union (`link-snapshot` declares `string` but only assigns codes); no error message or address. A new log call must keep it that way.

## Deviations

- Docker splits a log line over 16 KB; the pieces are not JSON, so the filter drops them and such a line never reaches Grafana (the request is still counted in the metrics). Joining them would mean changing the tested filter; noted in the runbook.

## Dashboard (T014)

- `reminder-sweep` has no last-success metric, so "minutes since the last good run" is derived from the job counter over one day (accurate to about 3 minutes).
- "At most 14 days" covers the default range and the quick ranges; a custom range can be longer, and retention limits what it shows.
- Not tried against a live Grafana (quick ranges, phone layout).
