# Quickstart: validating app metrics

Names are in [contracts/metrics.md](contracts/metrics.md); tables in [data-model.md](data-model.md).

## 1. Local, metrics on

```bash
METRICS_PORT=9464 pnpm dev          # api; the worker needs its own port, e.g. METRICS_PORT=9465 pnpm --filter @gobbit/api worker
curl -s localhost:9464/metrics | grep -E '^gobbit_http_requests_total|^gobbit_decisions_total'
```

Expect: request counts by route pattern (never a deck id), `gobbit_build_info`. Hit an unknown path, then expect `route="unmatched"` grow by one.

## 2. Unset means off

```bash
pnpm dev                            # METRICS_PORT unset
curl -s localhost:9464/metrics      # connection refused
```

## 3. Decisions counted

Ask for a sign-in link as an unknown address with `REGISTRATION_MODE=waitlist`; expect `gobbit_decisions_total{event="waitlist.join",...}` to rise and no address, hash or IP anywhere in the output (`grep -i '@'` finds nothing).

## 4. Poll with fakes

```bash
pnpm --filter @gobbit/api test usage-poll        # unit, fake fetch
pnpm job:run usage-poll                          # against a running worker; vendor keys unset → not_configured events
```

Expect one `usage_poll.vendor` event per resource (`not_configured` without keys) and `usage_poll.run` outcome `ok`. With a fake that fails Cloudinary, the other gauges still move and `gobbit_usage_success_timestamp_seconds{resource="cloudinary_credits"}` stays old.

## 5. Mail count

`pnpm test:int mail-sends` (Docker): a sign-in mail adds one `sent` row of kind `sign_in`; a Resend quota error adds a `quota` row; the table has no address column.

## 6. Public host answers nothing

```bash
pnpm compose:up
curl -s localhost:8080/metrics | head -1         # app not-found, no "# HELP"
curl -s localhost:8080/api/metrics | head -1
pnpm post-deploy-check                           # includes both probes (D569)
```

## 7. Series budget

`pnpm --filter @gobbit/api test series-cap` fails above 3,500 api series with every route and label at its maximum.
