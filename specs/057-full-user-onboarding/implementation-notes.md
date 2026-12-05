# Implementation notes: 057 full user onboarding

## Decisions / deviations

- T005: schema put in its own file schemas/own-deck-note.ts beside analytics-consent.ts (plan said auth.ts or me schema file)
- T019: the contract has no region `label`; the worker wrote "Your cards" / "הכרטיסים שלכם" (does not name the personal deck, D542). Owner to confirm.
- T023: `apps/web/src/deck-header/use-own-deck-note.ts` is an addition to the plan tree (plan put the D537 latch inline in `DeckLayout`); the caller passes `consentPending`, the hook does not derive it.
- T029/T030: phone (<480px) shows icon-only buttons per D211, so "Start a deck to share" has no visible label there (accessible name kept); body-to-buttons gap is the existing EmptyState rhythm. No direct sibling for a form inside a centred empty state (deck list renders NewDeckForm outside it). Screenshots: /tmp/claude-code/spec-preview/spec-0057/t029-*.png
- T025: extracted the consentPending rule into deck-header/use-consent-pending.ts (DeckHeader uses it too) and added own-deck-note-slot.ts (Browse context). Latch waits for me+config before deciding (cold-load bug found by screenshots; no DeckLayout unit test for it). Not checked: keep-place after closing note interactively, safe-top on a notched device. Screenshots: /tmp/claude-code/spec-preview/spec-0057/t025-*.png
- T032: no "co-owner on the owning account" case: accounts are 1:1 with users, so the owner case covers it; an owner-role member of another account gets the note per spec. A removed member gets a refusal (non-200), not a null note.
- T013: e2e does not close a "How to browse" hint and does not exercise the note above the Browse stage (a link-invite visitor lands in the card list, so Browse is never entered); Browse placement is covered by screenshots and BrowseScreen.test.tsx only. Locators rely on the English region label "Your cards".
- T035: no fixes needed; T032-T034 passed against T014/T016 unchanged. No unforeseen cases.
- T037: `pnpm test:e2e --grep "own-deck-note|welcome|invite"` = 16 passed, 2 failed, both in e2e/tests/full/waitlist-admin.spec.ts ("an entry invited with …"): the invite route returns 201 (admin-waitlist.ts:114) where the spec expects 200. Neither file is touched by 057; not fixed here.
- T042: quickstart steps 1-5 and the negative checks are covered by the int/e2e tests and screenshots; step 6 (go offline, tap close, PUT on reconnect, log line) was only unit-tested (OwnDeckNote.test.tsx, use-own-deck-note.test.ts), not run live. Keep-place after closing the note in Browse and safe-top on a notched device were not checked.
- T046: stage element and current card survive removing the note (jsdom test). Whether the real scroll-snap position survives the note-height layout shift was NOT checked in a browser.
- T043: converge found 3 gaps (T044-T046, all closed); ponytail review found no must-fix. Open: the "owns a deck" check in users.repo.ownDeckNoteDue scans decks by owner_account_id with no index leading on it (the only one is the partial default-deck unique); add one only if decks grow by orders of magnitude (plan Risks).
