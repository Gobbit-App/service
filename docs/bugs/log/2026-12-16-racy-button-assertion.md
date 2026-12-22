---
date: 2026-12-16
kind: logic
class: flaky-test
areas: apps/web/src/browse/BrowseScreen.test.tsx
caught_by: review
guard: none: a timing race that no check detects reliably
---

# A test failed under load because the button rendered after the heading

- **Cause**: `getByRole` ran once, right after an awaited query for a different element.
- **Fix**: `b70acd3` awaits the element with `findByRole`.
- **Missed because**: it passes on an idle machine. The same flake had happened before, and lazy editor chunks timed out too (`6a07773`).
- **Next time**: await each element that can render later; give lazy chunks a longer timeout.
