---
date: 2026-12-16
kind: ui
class: fix-side-effect
areas: packages/shared/src/rich-text/remark-styles.ts, apps/api/src/public/rich-text-css.ts
caught_by: screenshot
guard: apps/api/src/rich-text/render.test.ts
---

# Every line break showed an extra blank line

- **Cause**: the `pre-wrap` added by `239627a` made the newline that follows each rendered `<br>` visible.
- **Fix**: `b0bfeb5` renders a break as a bare `<br>`.
- **Missed because**: a rendering-wide CSS change was verified only against the bug it fixed.
- **Next time**: after a shared style or renderer change, look at ordinary content too, in app and public pages.
