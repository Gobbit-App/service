# Quickstart: Jobs dashboard

## Automated

`pnpm test:unit` and `pnpm test:int` (gauges against real pg-boss tables, promtool alert cases, dashboard and CI contract tests).

## By hand, once (maintainer)

1. Grafana: create a service account for the pipeline (role: Editor) and one token with an expiry date (an expired token fails the job visibly).
2. GitHub: create environment `Monitoring`, limit deployment branches to `main`, add secrets `GRAFANA_URL` and `GRAFANA_PUSH_TOKEN`. Check the branch limit is saved **before** adding the secrets.
3. Merge; check the `monitoring-push` job log shows both "pushed" lines and no token or address.
4. Run the manual production deploy.
5. Open the dashboard: 19 rows in the status table (FR-001); restart the worker and check a weekly job keeps its last success.
6. `pnpm job:run prune-waitlist` on the server and see its row change.
7. Alerts: stop the `worker` container's database access or lower one allowed time, confirm the email, restore.
