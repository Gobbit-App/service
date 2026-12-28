---
date: 2026-12-26
kind: logic
class: main-origin-link
areas: apps/api/src/services/notify.outgoing.ts, apps/api/src/services/notify.message.ts, apps/api/src/push/push-wiring.ts
caught_by: int
guard: apps/api/test/deck-origin.int.test.ts
---

# Reminder mails for a deck on its own domain linked to a page that did not open

- **Cause**: the notify service knew only the main origin, and the delivery context carried no deck id.
  The main host answers 404 for a deck with an active domain, so the card link was dead.
- **Fix**: the delivery context carries `deckId` and the card link is built with `deckOrigin`; the
  settings link stays on the main origin (PR #293).
- **Missed because**: 062 shipped with this gap noted as a deviation, and its link test (T072) covered
  shares and invites but not mails sent by the worker.
- **Next time**: when a deck's address changes, check every sender of links, the worker's too; build
  each deck link with `deckOrigin(deckId)`, never `APP_URL`.
