---
date: 2026-12-29
kind: ui
class: button-wrap
areas: apps/web/src/ui/buttons/ButtonRow.tsx, apps/web/src/reminders/DismissDialog.tsx, apps/web/src/styles.css, apps/web/src/editor/rich/rich-editor.css
caught_by: review
guard: apps/web/src/ui-system.test.ts, apps/web/src/ui/buttons/ButtonRow.test.tsx, e2e/tests/full/button-rows.spec.ts
---

# The reminder dismiss dialog showed three wide buttons of different sizes on two lines

- **Cause**: `ui-system.md` told every screen to use `flex-wrap: wrap` for its buttons, and each screen had its own container. Hebrew labels were long enough to break the line. The same pattern was in 47 places.
- **Fix**: one `ButtonRow` with equal widths on one line, or one column when that doesn't fit. All 47 places use it. The waitlist tabs, segments, saved filters and formatting toolbar no longer wrap either. In a list row (Settings, Your tokens) the buttons go under the text as one row instead of squeezing it.
- **Missed because**: the earlier fixes for the reaction row and the sign-in buttons guarded one screen each, so the class came back. The screenshots were compared with a sibling that had the same fault.
- **Next time**: when a layout fault comes from the written rule, change the rule, the component and the guard together, not the screen.
