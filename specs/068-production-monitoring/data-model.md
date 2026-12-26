# Data model: Production monitoring

No database change. Two things have constraints: the log line that leaves the server, and an alert rule.

## log_line

Built by the `safe` stage of [contracts/config.alloy](contracts/config.alloy). A field not listed here never leaves.

| Field | Constraint |
|---|---|
| `log_line.service` | label; `api` or `worker`; any other source is dropped |
| `log_line.level` | label; anything but `info`, `debug`, `trace`; `component` = `http` with `level` = `warn` is dropped |
| `log_line.component`, `log_line.event`, `log_line.outcome`, `log_line.reason` | copied; code constants in the app |
| `log_line.msg` | cut at the first colon or line break, then to 120 characters; `[removed]` if it contains `@` |
| `log_line.requestId` | letters, digits and `-` only, at most 64 characters, everything else removed: the caller may choose it (`X-Request-Id`); the reference for the full line on the server |
| `log_line.jobId` | copied; an id made by the job queue |
| `log_line.status` | copied; HTTP status |
| `log_line.errType`, `log_line.errCode` | the error's class name and code; never its message or stack |

A line that is not JSON is dropped. Kept 14 days by the service.

## alert_rule

Defined in [contracts/alerts.yml](contracts/alerts.yml).

| Field | Constraint |
|---|---|
| `alert_rule.name` | unique; stable, because the runbook refers to it |
| `alert_rule.severity` | `page` or `warn` |
| `alert_rule.summary` | one plain sentence; may contain only the labels `resource`, `queue` and `event` |
| `alert_rule.expr` | uses only metrics listed in `docs/design/metrics.md`, or `up`, `probe_success` and `node_*` |

## dashboard

Fixed id `gobbit-production`, 14-day range at most, one column on a phone.

| Row | Panels |
|---|---|
| Status | site up from outside; api, worker and server reporting; firing alerts; failed requests in % |
| Headroom | mail day, mail month, image credits, disk, memory: each in % of its limit, with the email and phone thresholds marked |
| Work | oldest waiting job by queue; minutes since the last good reminder run; hours since quotas were read |
| Errors | requests by status class; refusals in the last hour by event; latest log lines |
