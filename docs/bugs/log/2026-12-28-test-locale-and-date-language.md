---
date: 2026-12-28
kind: logic
class: environment-dependent-test
areas: vitest.config.ts, apps/web/src/cards/Card.tsx, apps/web/src/review/ReportsSection.tsx, packages/shared/src/last-checked
caught_by: unit
guard: vitest.config.ts, apps/web/src/cards/Card.test.tsx, apps/web/src/browse/sections/CardSource.test.tsx
---

# Web tests failed on a Hebrew machine, and some dates ignored the device's locale

- **Cause**: tests expected English from code that formats with the machine's locale. The device rule (D591) was missing from `CLAUDE.md`, so later work formatted a month with the reader language and report ages with `'en'`.
- **Fix**: the test run pins `LC_ALL`; those dates use the device locale; the rule is in `CLAUDE.md` and `docs/design/i18n.md`.
- **Missed because**: CI runs in an English locale, and the rule lived only in one spec's research.
- **Next time**: in the app pass no locale when formatting a date; stub the locale in a test that is about it.
