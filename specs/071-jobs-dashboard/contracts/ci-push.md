# Contract: `monitoring-push` job (`.github/workflows/ci.yml`)

- `needs: [test, e2e]`; `if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request'`
- `environment: { name: Monitoring, deployment: false }`; `permissions: { contents: read }`
- Steps: `actions/checkout` with `persist-credentials: false`, then the run step. No dependency install and no other action, so no third-party code shares the job with the token.
- `image` and `deploy` do not list it in `needs`.
- Settings: data-model.md `push_settings`. Both empty → `::notice::` and exit 0; one empty → exit 1.
- Before the push: `echo "::add-mask::<host part of GRAFANA_URL>"`, so a connection error cannot print it.
- Run: `printf '%s\n' "$GRAFANA_PUSH_TOKEN" | bash infra/monitoring/push.sh "$GRAFANA_URL"`
- `push.sh` change: when `CI` is non-empty, a refused call prints the path and status only.
