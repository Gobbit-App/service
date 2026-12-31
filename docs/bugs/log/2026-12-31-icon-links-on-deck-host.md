---
date: 2026-12-31
kind: logic
class: second-link-renderer
areas: apps/web/src/ui/buttons/IconLink.tsx, apps/web/src/app/host.ts
caught_by: unit
guard: apps/web/src/app/host-routes.test.ts, apps/web/src/ui/buttons/IconLink.host.test.tsx, e2e/tests/smoke/custom-domain.spec.ts
---

# On a deck's own domain the bell and invite links led to "Page not found", and "Go home" left for the main site

- **Cause**: `IconLink` navigated with the raw path, skipping `hostHref`, and `/notifications`, `/join` and `/` were not treated as paths of the deck host.
- **Fix**: `IconLink` maps through `hostHref`; `/notifications` and `/join` pass through, `/` stays on the host, and a test now places every top-level route.
- **Missed because**: the earlier entry of this class fixed `MoreMenu` only; no test opened the bell on a deck host.
- **Next time**: anything that renders an internal link itself must use `hostHref`, or render `NavLink`.
