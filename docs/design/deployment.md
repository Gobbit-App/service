# Deployment and request routing

_Overview: [architecture.md](../architecture.md). Decisions: [adr.md](../adr.md)._

Operational steps (Dokploy, backups, restore) are in [`infra/README.md`](../../infra/README.md).

## Deployment layout (D46)

Images come from GHCR (ADR-033); the database is a shared Postgres outside the Compose project (ADR-039); backups and restore are in `infra/README.md`. One origin `https://gobbit.niranhome.win`: Traefik routes `PathPrefix(/api)` to the API with a strip-prefix middleware (labels in `infra/docker-compose.yml`), so `API_URL=https://gobbit.niranhome.win/api`, `COOKIE_DOMAIN` unset, `CORS_ORIGINS=https://gobbit.niranhome.win`, `CLIENT_IP_HEADER=cf-connecting-ip`.

## Request routing

```
phone ─HTTPS─▶ Cloudflare ─tunnel─▶ cloudflared ─▶ Traefik ── Host(gobbit.niranhome.win) ──▶ web:80 (Caddy)
                                                                                              │
                     /api/*  (prefix stripped) ─────────────────────────────────────────────┼──▶ api:3000 ──▶ db
                     /s/*    (unchanged) ───────────────────────────────────────────────────┤
                     /stats/script.js, /stats/api/send (prefix stripped) ──────────────────┼──▶ shared Umami (other /stats/* → 404)
                     /assets/*, /icons/*, /og/*, /sw.js, /version.json, index.html ◀────────┘ files in /srv
```

- `apps/web/Caddyfile` owns the routing and the response headers (D51, D54). Upstream `{$API_UPSTREAM:api:3000}`. Unknown paths fall back to `index.html`.
- Cache headers: `/assets/*` immutable for a year (hashed names); `/icons/*`, `/og/*`, `/favicon.svg` one day; everything else (HTML, `sw.js`, the manifest, `version.json`) `no-cache`. Responses are `zstd`/`gzip` encoded.
- The API has no Traefik labels and is not on `dokploy-network`; only `web` is. Umami is not in this project: `web` reaches the shared instance's container over `dokploy-network` (D341).
- `/stats/script.js` (cached one day) and `/stats/api/send` go to `{$ANALYTICS_UPSTREAM:umami:3000}`; Compose sets the shared Umami's container name (`services-umami-4viuzs-umami-1:3000`); the local overlay runs its own `umami` with the alias `gobbit-umami`. The CSP needs no change: the tracker is same-origin.
- `/version.json` (`{ "commit" }`) is written at image build time from `GIT_SHA`. Smoke waits for it as it does for `/health`.
- Locally, `pnpm dev` runs Vite on 5173 and proxies `/api` (strip) and `/s` to `localhost:3000`, so magic links, cookies and the API share one origin in every setup (D64). `pnpm compose:up` serves the built image on `127.0.0.1:8080`.

## CI and deploy (Phase 3 deviations)

- **CI `deploy` job**: the Dokploy webhook runs once after the `image` matrix (api, web) finishes, not inside it. Dokploy rejects the webhook with 400 unless the Compose service has Autodeploy enabled; the step prints Dokploy's response body on failure (`curl --fail-with-body`). The POST carries a GitHub-push-shaped body (`X-GitHub-Event: push`, `head_commit.{id,message}` = short SHA and `<commit subject> — <sha7>`, or `Manual redeploy (<actor>)` on dispatch) so Dokploy's Deployments list shows what each deploy released; the Compose source is the repo (*Git*, `main`), so Dokploy matches `ref` against the branch, clones `main` and runs `infra/docker-compose.yml` as committed (D341, ADR-073). The same info goes to the job summary.
- **Repo-driven Compose (D341, ADR-073)**: until 2026-11-06 the Dokploy Compose was a `raw` copy pasted by hand. It drifted: a package rename reached the repo file but not the copy, and the worker crash-looped in production while CI's e2e (which runs the repo file) stayed green. The service is now a *Git* source, so the file e2e tests is the file production runs. Container logs rotate (`x-logging`: json-file, 50 MB × 10), which the pasted copy had and the repo didn't.
- **Dead man's switches (D342, ADR-074)**: `api` and `worker` each ping their own Healthchecks.io check (`HEALTHCHECK_API_URL`, `HEALTHCHECK_WORKER_URL`) after a DB check: the API every 60 s, the worker after its 30 s heartbeat, throttled to one ping a minute. A failed check sends `/fail`. Period 1 min and grace 3 min alert within about 4 minutes, by push and email; setup and the stop-the-container test are in `infra/README.md` → *Monitoring*. The ping URL is operator config, so it uses plain `fetch`, not `safe-fetch`.
- **Manual deploy**: `ci.yml` also runs on `workflow_dispatch`. On `main` it builds and deploys exactly like a push (tests still gate it, and `smoke.yml` follows through `workflow_run`); on other branches it only runs the tests.
- **Docs-only gate**: `ci.yml` starts with a `changes` job (`dorny/paths-filter`, `predicate-quantifier: every`); `test` runs only if some changed file is outside `*.md`, `docs/**`, the plan files (`specs/**`, `plans/**`, `.specify/**`, `.claude/**`), `.github/ISSUE_TEMPLATE/**`, `LICENSE` and `apps/api/api.http`, and `image`/`deploy` follow `test`. The gate is job-level, not trigger-level `paths-ignore`, so a required check reports "skipped" (passing) instead of staying pending. Pushes to `main` diff against the head of the last successful non-PR CI run on `main` (`gh run list`), not `github.event.before`, because `cancel-in-progress` can cancel a code run and a following docs-only push must still deploy it. Manual dispatches, a missing previous run, or a skipped filter all run everything. `smoke.yml` first checks that the triggering run's `deploy` job succeeded, so it doesn't wait for a commit that was never deployed.
- **Metrics (059, D561)**: `api` and `worker` serve Prometheus metrics on an internal `METRICS_PORT` (`expose` only, never published); an hourly `usage-poll` reads vendor usage. See [metrics](metrics.md).

## Production monitoring (068, ADR-101)

Production only; setup and runbook are in [`infra/README.md`](../../infra/README.md#production-monitoring-068-adr-101).

- **Collector**: the `alloy` service in `infra/docker-compose.production.yml` (profile `monitoring`) sends app and server numbers and filtered log lines to Grafana Cloud. It is read-only, has no capabilities, published port or Docker socket, and is capped at 256 MB. Server numbers need no host mount (D680).
- **Deploy step**: `production-deploy.sh` starts it after the app, only when `GRAFANA_CLOUD_TOKEN` is set, with a 120 s timeout; a failure prints a warning and the deploy succeeds (D678).
- **journald**: `api` and `worker` log to the server's journal, token or not, so the server needs journald before the deploy; `docker logs` still works. The collector reads the journal read-only and rebuilds each line from an allow-list; the other services keep `json-file` and send nothing (D679).

### Deviations

- Logs come from `api` and `worker` only, not all services as the go-list said: database, web server and tunnel lines carry personal data and sign-in links.
- A smaller first set than the go-list's K3 (the rest is listed in [metrics](metrics.md)).
- No warning for missing backups yet; it ships with the backups.
- The planned label-overflow warning is left out: it points at a coding slip, not at a problem people feel.
- A log line over 16 KB is split by Docker and never reaches Grafana; its failure is still counted.
- `reminder-sweep` has no last-success metric, so the dashboard derives "minutes since the last good run" from the job counter over one day (accurate to about 3 minutes).
- The dashboard's 14-day limit covers the default and quick ranges; a custom range can be longer, and retention limits what it shows.
