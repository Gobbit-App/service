---
date: 2026-12-26
kind: logic
class: sw-route-match
areas: apps/web/src/sw-routes.ts, apps/web/src/sw.ts
caught_by: unit
guard: apps/web/src/sw-routes.test.ts
---

# A returning signed-out visitor got "Page not found" instead of the landing page

- **Cause**: Workbox tests the navigation denylist against the path plus the query string. `/^\/welcome(\/joined)?$/` missed `/welcome?from=app`, the address the app sends a signed-out `/` to, so the service worker answered with the app shell, which has no such route. Every exact-path entry had the same flaw.
- **Fix**: exact paths end in `(\?|$)`.
- **Missed because**: the tests matched bare paths against the patterns, and a first visit has no service worker yet, so only a second visit breaks.
- **Next time**: test service worker routes through Workbox's own matcher, with a query string, and check a signed-out second visit.
