# Research: Production monitoring

Decisions D677–D686. D677 becomes ADR-101. Versions were checked in December 2026. "Tried" means run locally for this plan.

## D677 One hosted place, one collector, and the ping check stays

- **Decision**: Grafana Alloy on the production server sends metrics and log lines to Grafana Cloud (free plan, EU region). Healthchecks.io stays as it is (D342).
- **Why**: one place for numbers, logs, alerts and the outside check, with nothing to run or back up. The two services fail independently, so an outage of either still leaves an alarm.
- **Alternatives**: Prometheus, Loki and Grafana on the same server (dies with it, uses its memory); alerting from the app (cannot report its own death).
- **Free allowance**: 10,000 series, 50 GB of logs a month, 14 days, 100,000 outside checks a month. Estimated use: about 2,500 series, far below 1 GB of logs, and 86,400 checks (one a minute from two places). The checks are the one allowance that goes above 50%; it is a fixed number and cannot grow.

## D678 Started after the app, and never able to fail a deploy

- **Decision**: the `alloy` service has the Compose profile `monitoring`, which is not in `COMPOSE_PROFILES`. `production-deploy.sh` starts it in its own step, after the app is healthy, only when `/opt/gobbit/.env` has a `GRAFANA_CLOUD_TOKEN`. The step has a time limit and a failure prints a warning.
- **Why**: tried: `docker compose up --wait` fails when any started service is unhealthy, so a collector in the normal set could fail a deploy. `--no-deps` keeps the step from touching the app. `--force-recreate` is needed because a changed configuration file alone does not restart a container.
- **Known limit**: emptying the token stops new starts, not a running collector. The runbook removes it by hand.

## D679 Logs through journald, and only an allow-list leaves

- **Decision**: in production `api` and `worker` log to the system journal. Alloy reads the journal folder read-only and rebuilds each line from named fields (data-model.md). Database, web server and tunnel lines are not sent.
- **Why**: reading container logs the usual way needs the Docker socket, which is root on the server, or the folder that holds every container's files. Database errors quote values; web server and tunnel lines hold IP addresses and links with tokens.
- **Tried**: a filter that removes known fields leaks the ones nobody thought of. `stage.pack` leaks too: it re-attaches the original line. The allow-list let nothing through in the test with sample lines.
- **Compose detail**: `logging: !override` is required. A plain merge keeps `max-size` and `max-file`, which the journald driver refuses, and the container is then not created.
- **Consequence**: these two services depend on the server having journald, so the runbook checks it **before** the merge is deployed. `docker logs` keeps working. The journal has its own size limit, set once on the server.

## D680 Server numbers without mounting the server's disk

- **Decision**: Alloy's built-in host collector, with no host folder mounted.
- **Why**: inside a container `/` sits on the disk that holds Docker's data, which on a one-disk server is the disk that fills up. Processor and memory numbers are the server's own.
- **Check**: the quickstart compares the number with `df` on the server once.

## D681 Alert rules in Prometheus format, tested, and pushed by a script

- **Decision**: `infra/monitoring/alerts.yml` in Prometheus format, tested with `promtool test rules`, pushed with Grafana's Prometheus import endpoint, which turns them into Grafana rules.
- **Why**: it is the only format with a test tool that needs no server. Tried on Grafana 13.4: pushing twice changes nothing, and a rule removed from the file is removed there.
- **Alternatives**: Terraform (a new tool and state to keep for one file); Grafana's own export format (no tests, long); clicking (not reviewable).
- **Not confirmed**: that the free plan offers the endpoint, and the metrics data source's id (`grafanacloud-prom`). Both are checked in the first setup step. If the endpoint is missing, the same file can be loaded into the hosted Prometheus ruler with `mimirtool`. If the plan has no outside check, use a separate uptime service with its own phone message and leave out `SiteDown`.

## D682 The page is one JSON file with a fixed id

- **Decision**: `infra/monitoring/dashboard.json`, pushed by the same script; the same id means a push replaces the page.
- **Why**: reviewable and restorable (Track K3). Edits made in the browser are lost on the next push, on purpose.

## D683 Two severities, routed by hand once

- **Decision**: every rule carries `severity: page` (phone and email) or `severity: warn` (email). Contact points, the routing and the outside check are created by hand from the runbook.
- **Why**: they hold a phone channel's token and an address, which must not be in a public repository, and they rarely change.
- **Missing numbers** (`MetricsMissing`) are `page`, by the maintainer's choice on 2026-12-26: while they are missing, every other rule is blind. It rings after 10 minutes when one process is down, and after 15 when nothing arrives, because Prometheus trusts the last number for 5 minutes (tested).
- **Refusals** (`RefusalsHigh`) are `warn`, one alert for each event over 50 in an hour, by the maintainer's request on 2026-12-26. A refusal means the protection worked, so it does not ring the phone. One address can cause at most 20 to 30 checked sign-in attempts an hour, so 50 of one kind is beyond one person's mistakes. The limit is a guess until there is traffic to compare with. Not caught: page scanning that ends in plain "not found" answers, which is constant on the internet and only shown on the page, and what Cloudflare blocks before it reaches the server.

## D684 Rules that work with counters that start missing

- **Decision**: rules that must catch a single event compare the total with its own value some minutes earlier.
- **Why**: a counter with labels does not exist until its first event, and `increase()` misses that step. Tried: the usual form misses the first refused mail. Rules also use `absent()` where silence is itself the problem, because a rule without data counts as healthy.
- **Accepted**: an event in the first minutes after a restart, right after an earlier one, may be missed until the next one.

## D685 Five optional settings, on the production server only

- **Decision**: `GRAFANA_METRICS_URL`, `GRAFANA_METRICS_USER`, `GRAFANA_LOGS_URL`, `GRAFANA_LOGS_USER`, `GRAFANA_CLOUD_TOKEN`. Approved by the maintainer on 2026-12-26 (constitution VII).
- **Why five**: metrics and logs have their own address and account number. Writing the addresses in the repository would publish which account is used.
- **No setting for the push script**: it takes the address as an argument and its token on standard input, from the maintainer's own machine.

## D686 Pinned and boxed in

- **Decision**: `grafana/alloy:v1.23.0`, pinned by digest. Read-only file system, all capabilities dropped, no privilege gain, 256 MB memory limit, usage reporting off, no published port.
- **Why**: it can read the server's whole journal, not only the app's lines, and it holds a credential. Only the allow-list decides what leaves. Tried with exactly these limits: it starts, reports ready and uses about 50 MB.

## Reuse check (constitution IX)

| Need | Checked | Outcome |
|---|---|---|
| App numbers | `prom-client` metrics of 059 | all present, no app change |
| Outside check | `post-deploy-check`, Healthchecks.io | neither tests the public address continuously; Grafana's own check does |
| Log filter in the app | `lib/logger.ts` redaction | it removes known keys only; an allow-list is needed where lines leave |
| Rule tests | Vitest | cannot evaluate PromQL; `promtool` runs in a container, as the database tests already do |
