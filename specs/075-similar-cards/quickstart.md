# Quickstart: Similar cards

Checks that the feature works. Contract: [contracts/similar-api.md](contracts/similar-api.md). Constraints: [data-model.md](data-model.md).

## Before

`pnpm install`, Docker running. Real suggestions in the local app need an embedding key in the root `.env` (as for meaning-based search) and the worker running (`pnpm dev`).

## Automated

```
pnpm test:unit
pnpm test:int
pnpm test:search          # includes the similar cards gate; fails if vectors are missing
pnpm test:e2e             # full tier: similar-cards.spec.ts
```

Filling the vectors after a change to the evaluation set needs a key: `pnpm test:search:update similar-eval`, then commit `similar-embeddings.json`. The file filter keeps the search evaluation's own cache as it is.

## By hand

Import the evaluation cards into a shared deck and publish them. Wait for the worker to index them.

| # | Do | Expect |
|---|----|--------|
| 1 | Browse to a lawyer and rest | The Similar pill appears; nothing moves |
| 2 | Tap it | Another lawyer fills the screen at once, "Similar cards" on top |
| 3 | Swipe to the last one, then Back once | The first lawyer, same category; the next swipe gives the card that followed it before |
| 4 | Open full view on a suggestion, Back, Back | The suggestion, then the starting card |
| 5 | Rest on a card with no relatives | The screen is the same as on `main` |
| 6 | Go offline, rest on a card not seen yet | Same as 5, no error |
| 7 | Archive the only suggestion inside the similar view | Back on the starting card |
| 8 | Reload inside the similar view | The similar view or the starting card |
| 9 | Open a relocation guide by address | "Similar cards" list at the very end; a row opens its card, Back returns |
| 10 | As a viewer, with a close card in a private category | It is never suggested, and the list has no gap |
| 11 | Hebrew reader at 320 px, longest content, light and dark | Pill on one line, mirrored, clear of the action bar and of the card's last line |
| 12 | Screen reader in the similar view | Opening, position and return are announced |

## Measure

- SC-004: on the local stack with a deck of 2,000 cards, time from the card settling to the pill, throttled to a normal mobile connection, 20 cards. The same for the list on 20 card pages. Also the warm time of `GET /items/{id}/similar` against the plan's goal. Record it in `implementation-notes.md`.
- SC-002: the numbers printed by `pnpm test:search`, in `implementation-notes.md` and the comment of `Similar.maxDistance`.
