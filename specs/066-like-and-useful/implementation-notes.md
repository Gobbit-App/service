# Implementation notes: Like and useful

Unattended run. Each assumption takes the most conservative option.

## Assumptions

1. `checklists/reactions.md` has 24 unticked questions. They are for the reviewer (READY.md lists no blocking question), so implementation proceeded and the boxes stay unticked.
2. Numbers re-checked against `main` (`dc4af5d`): 065 took migration `0043`, so this feature uses `0044`. D659–D667 and ADR-099 are still only reserved for 066.

## Decisions the plan did not make

- The reaction buttons' tooltip is anchored to the row, not the button: the offline text is wider than a button and the card clipped it (seen with Hebrew words).
- The Hebrew screenshots come from a temporary local build: `useReaderLanguage` is pinned to `en`, so the Hebrew words do not show in the app until that pin is lifted.

## Deviations

- FR-010, T023: the reaction words follow the reader language like all card copy, but `useReaderLanguage` is pinned to `en` app-wide until the Hebrew switch (D595). Hebrew decks show "Like" and "Useful" until then. The Hebrew words are covered by unit tests; the e2e spec does not assert them.
