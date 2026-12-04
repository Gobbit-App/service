# Implementation notes: 057 full user onboarding

## Decisions / deviations

- T005: schema put in its own file schemas/own-deck-note.ts beside analytics-consent.ts (plan said auth.ts or me schema file)
- T019: the contract has no region `label`; the worker wrote "Your cards" / "הכרטיסים שלכם" (does not name the personal deck, D542). Owner to confirm.
- T023: `apps/web/src/deck-header/use-own-deck-note.ts` is an addition to the plan tree (plan put the D537 latch inline in `DeckLayout`); the caller passes `consentPending`, the hook does not derive it.
- T029/T030: phone (<480px) shows icon-only buttons per D211, so "Start a deck to share" has no visible label there (accessible name kept); body-to-buttons gap is the existing EmptyState rhythm. No direct sibling for a form inside a centred empty state (deck list renders NewDeckForm outside it). Screenshots: /tmp/claude-code/spec-preview/spec-0057/t029-*.png
- T025: extracted the consentPending rule into deck-header/use-consent-pending.ts (DeckHeader uses it too) and added own-deck-note-slot.ts (Browse context). Latch waits for me+config before deciding (cold-load bug found by screenshots; no DeckLayout unit test for it). Not checked: keep-place after closing note interactively, safe-top on a notched device. Screenshots: /tmp/claude-code/spec-preview/spec-0057/t025-*.png
