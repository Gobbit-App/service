# Contract: collector service, deploy step and push script

## Service `alloy` (production overlay only)

- Image `grafana/alloy:v1.23.0@sha256:b209f37fad4426ba7ce4bc9911a5b4db3d369502543558845c7d3699fd48fb74`; `profiles: [monitoring]`; `restart: unless-stopped`.
- Command: `run --disable-reporting --storage.path=/data /etc/alloy/config.alloy`. The default listen address (`127.0.0.1:12345`) stays.
- `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `mem_limit: 256m`, json-file logging like `cloudflared`.
- Mounts, all but `/data` read-only: the configuration file, `/var/log/journal`, the named volume `alloy` at `/data`. No other host path, no Docker socket.
- Environment: only the five settings of research D685, each `${NAME:-}`.
- No `ports`, no `expose`, no `depends_on`. No healthcheck: nothing would act on it, and `MetricsMissing` covers a stuck collector.

`api` and `worker` in the same overlay: `logging: !override { driver: journald }`.

## Deploy step (`infra/production-deploy.sh`)

After the app's `up` succeeded and before the image prune:

- runs only if `/opt/gobbit/.env` has a line `GRAFANA_CLOUD_TOKEN=` with a value;
- `docker compose … --profile monitoring up -d --no-deps --force-recreate alloy`, stopped after 120 seconds (`timeout`);
- any failure prints `warning: monitoring did not start` to stderr and the deploy still ends with `deployed <sha>` and exit code 0.

## Push script (`infra/monitoring/push.sh <grafana-url>`)

- Refuses an address that does not start with `https://` (exit 2). Reads the token from standard input, without echo when typed. The token is passed to `curl` through standard input (`--config -`), never as an argument, and never printed.
- `POST /api/convert/prometheus/config/v1/rules`, `Content-Type: application/yaml`, `X-Grafana-Alerting-Datasource-UID: grafanacloud-prom`, `X-Grafana-Alerting-Exec-Err-State: Error`. Body: `alerts.yml` with its first key `groups:` replaced by `Gobbit production:`, the folder.
- `POST /api/dashboards/db`, body `{ "dashboard": <dashboard.json>, "overwrite": true }`.
- No redirect is followed, so the token goes only to the address given.
- Any answer other than 2xx: print the status and body, exit 1.
- Service account permissions: write alert rules and dashboards, read data sources (the Editor role covers them). The runbook creates it with a token that expires within a day, because pushes are rare.
