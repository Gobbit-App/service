# 068 Implementation notes

Unattended run.

## Decisions the plan did not make

- Tests use `prom/prometheus:v3.17.0` for `promtool` (the contracts name no tag).
- `config.alloy` scrapes port 9464; a server that overrides `METRICS_PORT` would lose the app numbers. Left as the contract has it (`MetricsMissing` would report it).
- T021 and T022 are the maintainer's, after the merge; they stay unticked.

## Deviations
