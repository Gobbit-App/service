# Data model: Jobs dashboard

No tables or migrations. Gauges only; `queue` is always one of `QUEUES`.

## queue_status

| Field | Metric | Labels | Rule |
|-------|--------|--------|------|
| queue_status.last_success | `gobbit_job_last_success_timestamp_seconds` | `queue` | newest `completed_on` among `completed`; absent when none |
| queue_status.last_result | `gobbit_job_last_result` | `queue` | 1 completed, 0 failed, of the newest `completed_on` among both; absent when none |
| queue_status.failed | `gobbit_job_failed` | `queue` | count of `failed` rows (a job gets there once, after its last retry; kept 7 days); 0 for every queue with none |
| queue_status.failed_last_hour | `gobbit_job_failed_last_hour` | `queue` | count of `failed` rows with `completed_on` in the last hour; 0 for every queue with none |
| queue_status.scheduled_since | `gobbit_job_scheduled_since_timestamp_seconds` | `queue` | `pgboss.schedule.created_on`; absent when not scheduled |
| queue_status.overdue_after | `gobbit_job_overdue_after_seconds` | `queue` | positive integer from D701; every cron queue, switched on or not |
| queue_status.waiting | `gobbit_queue_depth` (059, existing) | `queue`, `state` | unchanged; the table column sums `created` and `retry` |

**Row kinds**: no `overdue_after` = on demand; `overdue_after` without `scheduled_since` = switched off; both = scheduled. Every queue has a row because `failed` is always exported.

## heartbeat

| Field | Metric | Labels | Rule |
|-------|--------|--------|------|
| heartbeat.last_good | `gobbit_heartbeat_last_success_timestamp_seconds` | none | unix seconds; absent until the first good tick |

## push_settings

| Field | Where | Rule |
|-------|-------|------|
| push_settings.url | secret `GRAFANA_URL`, environment `Production` | starts `https://` (checked by `push.sh`) |
| push_settings.token | secret `GRAFANA_PUSH_TOKEN`, same environment | non-empty; stdin only |

Both empty: skip. Exactly one: fail.

## Allowed times (D701)

| Queues | Seconds |
|--------|---------|
| `reminder-sweep` | 900 |
| `ingest-sweep`, `embed-sweep`, `domain-check-pending` | 1800 |
| `event-roll-sweep` | 2700 |
| `usage-poll`, `domain-check-active` | 10800 |
| `erase-accounts`, `prune-sign-ins`, `domain-sweep`, `media-sweep`, `link-check-sweep` | 93600 |
| `prune-search-queries`, `prune-deleted-items`, `prune-waitlist`, `prune-ingest-jobs` | 691200 |

`embed-item`, `ingest`, `link-snapshot` are on demand: no allowed time.
