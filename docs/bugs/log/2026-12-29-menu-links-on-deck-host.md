---
date: 2026-12-29
kind: logic
class: second-link-renderer
areas: apps/web/src/ui/MoreMenu.tsx, apps/web/src/app/host.ts
caught_by: unit
guard: apps/web/src/ui/MoreMenu.host.test.tsx
---

# On a custom deck domain, ⋯ menu links to account pages stayed on the domain

- **Cause**: `MoreMenu` draws its own anchors and navigated with the raw path, skipping the `hostHref` step that `NavLink` applies.
- **Fix**: the menu maps every `href` through `hostHref`; account pages load on the main site, PR #311.
- **Missed because**: host tests covered `hostHref` and `NavLink`, not the menu.
- **Next time**: anything that renders an internal link itself must use `hostHref`, or render `NavLink`.
