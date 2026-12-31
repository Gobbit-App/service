---
date: 2026-12-31
kind: logic
class: second-link-renderer
areas: apps/web/src/ui/buttons/IconLink.tsx, apps/web/src/app/host.ts
caught_by: unit
guard: apps/web/src/app/host.test.ts, e2e/tests/smoke/custom-domain.spec.ts
---

# On a deck's own domain the notifications bell led to "Page not found", and "Go home" left for the main site

- **Cause**: `IconLink` navigated with the raw path, skipping `hostHref`, and `/notifications` and `/` were not treated as paths of the deck host.
- **Fix**: `IconLink` maps through `hostHref`; `/notifications` passes through and `/` stays on the host.
- **Missed because**: the earlier entry of this class fixed `MoreMenu` only; no test opened the bell on a deck host.
- **Next time**: anything that renders an internal link itself must use `hostHref`, or render `NavLink`.
