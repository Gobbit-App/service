# Contract: `monitoring-push` job (`.github/workflows/deploy-production.yml`)

- `needs: deploy`, so it runs only after a successful deploy. The `deploy` job gains `outputs: { sha: <the picked commit> }`.
- `environment: { name: Production, deployment: false }` (exists, limited to `main`); `permissions: { contents: read }`; a `timeout-minutes`.
- A separate job, so a failed push leaves the recorded deployment as successful.
- Steps: `actions/checkout` with `ref: <the deployed commit>` and `persist-credentials: false`, then the run step. No dependency install and no other action, so no third-party code shares the job with the token.
- `ci.yml` does not change: a merge pushes nothing.
- Settings: data-model.md `push_settings`. Both empty → `::notice::` and exit 0; one empty → exit 1.
- Before the push: `echo "::add-mask::<host part of GRAFANA_URL>"`, so a connection error cannot print it.
- Run: `printf '%s\n' "$GRAFANA_PUSH_TOKEN" | bash infra/monitoring/push.sh "$GRAFANA_URL"`
- `push.sh` change: when `CI` is non-empty, a refused call prints the path and status only.
