---
date: 2026-12-26
kind: logic
class: shared-rate-limit
areas: apps/api/src/app.ts, apps/web/Caddyfile
caught_by: e2e:full
guard: apps/api/test/public-read.int.test.ts
---

# Members got a 429 instead of the app after 600 page loads an hour from one IP

- **Cause**: Caddy asks the API's `/host` before every page load (062), and `/host` counted in the
  anonymous read budget, so members sharing an address used up the strangers' limit and each other's.
- **Fix**: `/host` has no limit; the host lookup runs before any limiter, so the limit saved no work.
- **Missed because**: each PR runs only the smoke tier, which stays under 600 loads, and the full
  suite had no nightly run.
- **Next time**: before putting a route in a per-IP budget, check who calls it and how often; a proxy
  subrequest multiplies.
