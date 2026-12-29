---
date: 2026-12-29
kind: ux
class: event-scope
areas: apps/web/src/ui/MoreMenu.tsx
caught_by: unit
guard: apps/web/src/ui/MoreMenu.test.tsx
---

# Scrolling a long menu closed it

- **Cause**: the close-on-scroll listener is on `window` in the capture phase, so it also heard the
  menu's own scroll.
- **Fix**: scroll events from inside the menu are ignored. Found while adding the category scroll area.
- **Missed because**: long menus got `overflow-y: auto` with no test that scrolled one.
- **Next time**: a capture-phase `scroll` listener that dismisses an overlay must exclude the overlay.
