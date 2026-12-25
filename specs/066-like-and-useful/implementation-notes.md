# Implementation notes: Like and useful

Unattended run. Each assumption takes the most conservative option.

## Assumptions

1. `checklists/reactions.md` has 24 unticked questions. They are for the reviewer (READY.md lists no blocking question), so implementation proceeded and the boxes stay unticked.
2. Numbers re-checked against `main` (`dc4af5d`): 065 took migration `0043`, so this feature uses `0044`. D659–D667 and ADR-100 are still only reserved for 066.

## Decisions the plan did not make

- The reaction buttons' tooltip is anchored to the row, not the button: the offline text is wider than a button and the card clipped it (seen with Hebrew words).
- The Hebrew screenshots come from a temporary local build: `useReaderLanguage` is pinned to `en`, so the Hebrew words do not show in the app until that pin is lifted.

## Deviations

- D666: after a failed press the cached lists, card and search results are marked stale and refetched, unless another press on the same card is still saving. The rollback alone can restore an earlier guess when one button failed on two surfaces.
- FR-010, T023: the reaction words follow the reader language like all card copy, but `useReaderLanguage` is pinned to `en` app-wide until the Hebrew switch (D595). Hebrew decks show "Like" and "Useful" until then. The Hebrew words are covered by unit tests; the e2e spec does not assert them.

## SC-004 timing (T028)

`GET /decks/{id}/items?limit=20` as a reader, shared deck, 20 cards with 200 reactions each (100 Like, 100 Useful, from 200 members). Before is `dc4af5d` run from a temporary worktree, after is this branch; both apps ran in one process against the same Testcontainers Postgres, requests interleaved, 50 warm-up pairs then 500 timed pairs, two runs.

| Run | Before median / p95 | After median / p95 | Added median |
| --- | ------------------- | ------------------ | ------------ |
| 1   | 16.4 / 24.7 ms      | 19.0 / 29.8 ms     | 2.6 ms       |
| 2   | 16.2 / 24.6 ms      | 18.8 / 26.6 ms     | 2.6 ms       |

Pass (limit: under 50 ms). The response grew from 12,258 to 13,918 bytes. These are in-process API times: network and browser rendering are not included, and the local Compose stack was not used (a throwaway test, since deleted).

- **Reaction row on a narrow card**: the row first wrapped, so long totals stacked the buttons. It now stays on one line and drops both words instead (`docs/bugs/log/2026-12-25-reaction-buttons-wrap.md`).
