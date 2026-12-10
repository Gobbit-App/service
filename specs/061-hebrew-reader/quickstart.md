# Quickstart: validating 061

Contracts: [me-reader-language](contracts/me-reader-language.md), [reader-frame](contracts/reader-frame.md). Data: [data-model](data-model.md).

## Prerequisites

`pnpm install`, Docker running, `.env` per `README.md`; `pnpm db:migrate && pnpm db:seed`, then `pnpm dev`.

## Automated

```bash
pnpm typecheck                 # every Hebrew copy object has every English key (FR-013)
pnpm test:unit                 # route classification, reader language, copy ratchet at 0, dates, problems, Browse direction
pnpm test:int                  # PUT /me/reader-language, the CHECK, one case per invite door
pnpm build:web && pnpm budget  # initial JS stays under 150 KB gzip
pnpm test:e2e                  # includes @full e2e/tests/full/hebrew-reader.spec.ts
```

## Manual walkthrough (phone 412 px and desktop 1280 px, light and dark)

1. As the owner, set a communal deck's language to Hebrew and create an invite link.
2. In a private window, open the link, join and sign in. The way in, consent and welcome are Hebrew (054); the deck home that follows is Hebrew and right to left.
3. Browse: the next category is the swipe toward the left; arrow keys and the back and forward icons follow.
4. Open a card of each type and check the dates (relative words, event times, reminder due dates): formatted by the browser's locale, with the words around them in Hebrew.
5. Search, Ask (with an AI key), the deck list, notifications, Settings, the profile page, the personal deck: all Hebrew.
6. Open the editor: English, left to right, as today. Back to the deck: Hebrew again.
7. Go offline and reload: the first screen is already Hebrew.
8. Settings → Language → English: the app switches at once. Offline, switch back to Hebrew and reload (still Hebrew); online again, a second device shows Hebrew after a reload.
9. As the owner (English): the Hebrew deck reads in English.
10. Sign out: the sign-in screen is English.

Expected: on reader screens in Hebrew, no English except "Gobbit" and what people wrote (SC-001); English screens unchanged (SC-003).
