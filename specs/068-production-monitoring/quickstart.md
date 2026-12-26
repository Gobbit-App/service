# Quickstart: Production monitoring

Part A needs no account. Part B is done once by the maintainer. The runbook in `infra/README.md` § Monitoring is the lasting version.

## A. Without an account

```bash
pnpm test:unit    # Compose shape, deploy step, push script, metric names
pnpm test:int     # alert rules (promtool) and the log filter (Alloy), in containers
```

Expected: all pass. The log filter test shows that no planted personal value gets out.

## B. First setup

**Before the merge is deployed** (a server without journald could not start the app):

1. On the server run `docker run --rm --log-driver journald alpine true` and check that `/var/log/journal` exists. Set `SystemMaxUse=1G` in `journald.conf`.

**Then**:

2. Create the Grafana Cloud account in an EU region. Create an access policy token with `metrics:write` and `logs:write` only.
3. Put the five settings in `/opt/gobbit/.env` (mode 600); both addresses start with `https://`. Run the `install` line of the deploy script again, then deploy.
4. In Grafana: numbers from `gobbit-api`, `gobbit-worker` and the server arrive within 3 minutes. Compare the disk number with `df /` on the server. Then prove that log lines arrive. `journalctl CONTAINER_NAME=gobbit-api-1 -n 1` and the same for `gobbit-worker-1` each show a line of the app. Send one test line for each, as root:

   ```bash
   for s in api worker; do
     printf 'CONTAINER_NAME=gobbit-%s-1\nMESSAGE={"level":"warn","component":"test","msg":"monitoring test","requestId":"test-%s"}\n' "$s" "$s" | logger --journald
   done
   ```

   Both show up in Grafana within a minute, with `service` `api` and `worker` and their reference.
5. Create the outside check (job `gobbit-production`, `https://thegobbit.app/api/health`, every minute, two places), the two contact points and the routing: `severity=page` to phone and email, `severity=warn` to email, first message at once, repeat every 4 hours.
6. After two hours of numbers (the quota reading is hourly), push the rules and the page. The token is a Grafana service account token that expires within a day; paste it when asked:

   ```bash
   infra/monitoring/push.sh https://<stack>.grafana.net
   ```

   Run it twice: the second run changes nothing.

## C. Fire every alert once (SC-001)

1. Outside check: change its path to one that answers 404. A phone message arrives within 6 minutes. Change it back: a recovery message arrives.
2. `docker stop gobbit-alloy-1` for 20 minutes: a phone message arrives after about 15. Start it again.
3. The rest: in a scratch copy of `alerts.yml`, change each remaining limit so that today's value is over it, and push the copy. Tick each message off, then push the real file. Never commit the copy.

## D. Other checks

- **SC-004**: deploy with a wrong token. The deploy succeeds and the site is up; a phone message says numbers stopped arriving. Restore the token and deploy.
- **SC-003**: after a week, search the received lines for `@`, `http`, `token` and a known test query. Expect nothing. The check counts only if lines arrived; if one part sent none, repeat the test lines of B4.
- **SC-006**: read the usage page of the account after a week.
- **Refusals**: after two weeks, compare the busiest hour of each kind on the page with the limit of 50, and change the limit if normal use comes near it.
