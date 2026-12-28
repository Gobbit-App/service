---
date: 2026-12-26
kind: ui
class: flex-overflow
areas: apps/web/src/styles.css, apps/web/src/cards/Card.tsx
caught_by: screenshot
guard: e2e/tests/full/last-checked.spec.ts
---

# Category chips ran under the "Added … ago" text on a narrow phone

- **Cause**: the card footer never wrapped, so a chip box shrunk below its chips overflowed into the age.
- **Fix**: the footer wraps; age and creator avatar move together to their own line (069).
- **Missed because**: screenshots used cards with one or two short categories.
- **Next time**: screenshot the card footer with three or more categories at 360 px.
