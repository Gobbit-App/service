---
date: 2026-12-25
kind: ui
class: button-wrap
areas: apps/web/src/cards/CardReactions.tsx, apps/web/src/ui/buttons/Button.tsx, apps/web/src/styles.css
caught_by: screenshot
guard: e2e/tests/full/reactions.spec.ts, apps/web/src/cards/CardReactions.test.tsx
---

# Like and Useful stacked onto two lines on a phone when their totals were long

- **Cause**: the reaction row was `flex-wrap: wrap` and always showed both words; the total was part of the label, so the word could not be dropped alone.
- **Fix**: the row never wraps; when the labelled buttons don't fit, both words are visually hidden and icon and total stay (PR #269).
- **Missed because**: screenshots used one-digit totals, so the row always fitted.
- **Next time**: screenshot a button row with its longest content (big counts, the longer language) at phone width.
