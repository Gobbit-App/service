---
date: 2026-12-31
kind: ux
class: host-unaware-ui
areas: apps/web/src/deck-header/DeckHeader.tsx, apps/web/src/app/back-target.ts, apps/web/src/share/ShareForm.tsx, apps/api/src/services/decks.service.ts
caught_by: screenshot
guard: apps/web/src/deck-header/DeckHeader.host.test.tsx, apps/web/src/share/ShareScreen.test.tsx, apps/api/test/scoped-session.int.test.ts, e2e/tests/smoke/custom-domain.spec.ts
---

# A deck on its own domain still showed the deck switcher and other signs of more decks

- **Cause**: custom domains narrowed the data to one deck, but the header, Back, the share form and the own-deck note never asked whether they were on a deck host.
- **Fix**: no switcher, deck-kind mark, Back to a deck list or deck picker there; no own-deck note for a scoped session.
- **Missed because**: tests checked what the switcher listed on a deck host, not that it should not exist.
- **Next time**: on a deck host the deck is the whole site: hide any control or mark that only means something with several decks.
