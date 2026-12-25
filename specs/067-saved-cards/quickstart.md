# Quickstart: Saved cards

Checks that the feature works end to end. Contract: [saved-api.md](contracts/saved-api.md). Rules: [data-model.md](data-model.md).

## Prerequisites

`pnpm install`, Docker running, `pnpm db:migrate && pnpm db:seed`, `pnpm dev`. Two members (A and B), two shared decks both belong to, and A's personal deck, each with a few published cards.

## Scenarios

1. **One list (US1)**: as A, favorite a card in deck 1, like and mark useful one in deck 2, favorite one in the personal deck. Open the ⋯ menu → Saved. Three rows, latest mark first, each with title, type, deck and labels; the deck 2 card once, with two labels.
2. **Open and return**: open a row, use the back control: Saved again. Reload on the card and go back: the same. As someone who may archive, archive a card opened from Saved: Saved again, without the card; press Undo: it returns. Delete one: the same. Archive a card opened from its deck: the deck, as before.
3. **Filters (US2)**: pick Useful: one card, address ends in `?label=useful`, still showing both its labels. Reload: still Useful. Open a card and go back: still Useful. Type `?label=nope`: All.
4. **Empty**: as B, with no marks: the page says which marks fill it. Each filter names its own label.
5. **Take back (US3)**: as A, unlike the deck 2 card and return: it stays under All and Useful and is gone from Liked.
6. **Access**: remove A from deck 2: the row is gone, with no count or hint. Add A again: it is back with its label. Repeat with a card moved to a category A can't see, an archived card, a deleted card and an unrevealed reminder.
7. **Privacy**: as B, Saved shows nothing of A's marks. Signed out, `GET /me/saved` is a 401.
8. **Custom domain**: with the local deck host set up as in the custom domain hand-off test, a saved card of that deck is listed on the main domain and opens on the deck's domain. On that domain, Saved lists only that deck's cards.
9. **Offline**: load All, go offline, reload: the list with the offline note, which says "stored on this device". Pick a filter never opened: it says it needs a connection.
10. **Language and size**: from a Hebrew deck the menu entry is in Hebrew; the page is English and a Hebrew title reads right to left inside it. At 360 px nothing scrolls sideways. The page works by keyboard alone.

## Measure (SC-002)

On the local stack, a member with 10 decks and 1,000 marked cards: record the time of `GET /me/saved` (first page, All and one filter, warm, median of 10) and the time from opening `/saved` to the first row. Goal: under 1 s to the first row. Record both in `implementation-notes.md`.

## Automated

```
pnpm typecheck && pnpm lint && pnpm test:unit
pnpm test:int
pnpm test:e2e
pnpm build:web && pnpm budget
```
