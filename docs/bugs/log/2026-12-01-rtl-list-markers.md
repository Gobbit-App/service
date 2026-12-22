---
date: 2026-12-02
kind: ui
class: rtl-layout
areas: apps/web/src/cards/TextCard.tsx, apps/web/src/styles.css
caught_by: screenshot
guard: none: jsdom renders no CSS
---

# List markers were cut off or missing in right-to-left and mixed-direction card lists

- **Cause**: each `li` picks its own direction (`dir="auto"`), but only the start side of the list had room for markers.
- **Fix**: took two tries. `ca4ae7f` added `dir` to `ul`/`ol`; `0e6302a` removed it and padded both sides.
- **Missed because**: the first fix was not checked against a list mixing Hebrew and English items.
- **Next time**: screenshot lists with all-LTR, all-RTL and mixed items.
