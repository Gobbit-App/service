---
date: 2026-12-26
kind: logic
class: cache-as-fresh
areas: apps/web/src/api/persist.ts, apps/web/src/deck-header/use-own-deck-note.ts
caught_by: unit
guard: apps/web/src/api/persist-restore.test.tsx
---

# The own-deck note was sometimes skipped for a whole visit

- **Cause**: saved queries keep their fetch counts, so a cache restored under a mounted deck page set
  `isFetchedAfterMount`. The note decides once per visit, and decided on the old copy.
- **Fix**: the persister zeroes the saved counts, so only a real fetch counts as one (PR #281).
- **Missed because**: the hook's tests passed `isFetchedAfterMount` in by hand; none restored a cache.
- **Next time**: when a rule trusts a query flag, test it with the persisted cache restored under it.
