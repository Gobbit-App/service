---
date: 2026-12-26
kind: ui
class: fixed-height-budget
areas: apps/web/src/styles.css, apps/web/src/cards/CardClamp.tsx
caught_by: e2e:full
guard: e2e/tests/full/long-cards.spec.ts
---

# Long list cards took two thirds of a phone screen instead of about 60%

- **Cause**: the cap reserves a fixed height for the card's title, meta and bar; the Like/Useful row
  (066) was added below the content without being reserved.
- **Fix**: a card with that row gives its height up from the content's share (PR #281).
- **Missed because**: each PR runs only the smoke tier, and the full suite had no nightly run.
- **Next time**: a new row in the list card also changes `--card-clip`.
