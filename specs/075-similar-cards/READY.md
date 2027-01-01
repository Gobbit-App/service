STATUS: READY

# 075 Similar cards — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

**One thing is not known yet: whether the suggestions will be good enough.** Nothing has been measured. See decision 1.

## Decisions to check

1. **How close is "similar" is measured first, and the work stops if it can't be done well.** Gobbit already stores a description of what each card means, for search. Suggestions are the cards whose meaning is closest, up to one fixed limit. The risk is real: a recommended lawyer and a recommended locksmith are written in much the same words. So the first step of the build is a test set with your examples (lawyer, accountant, baker, locksmith, relocation guides), in English and Hebrew. At least 9 of 10 suggestions must be right, and a baker or locksmith must never appear for a lawyer. If no limit achieves that, no screen is built and the results come back to you. This step needs a key for the service that reads card meaning.
2. **In Browse, a small "Similar" button appears above the action bar, and only when there is something behind it.** It shows a moment after the reader stops on a card, and nothing else moves. With no suggestions, or offline, or on an error, the screen looks exactly as it does today. The price is that some readers may not notice a button that comes and goes.
3. **One step back always returns to the starting card.** Tapping the button opens the suggestions in the same swiping view. To keep that promise, there is no "Similar" button inside the suggestions. Someone who wants to go further opens the card's own page, where the list at the end can be followed from card to card.
4. **Suggestions come only from the same deck, five at most.** A reader in several decks won't be pointed from one to another. This keeps decks separate and the suggestions easy to trust, but small decks will often have none.
5. **Only people who are signed in get suggestions.** Visitors to public decks don't see them in this version, although they might benefit most from finding more content.
6. **Reminders, events and surveys are never suggested,** because they belong to a moment. Their own pages can still suggest other cards.
7. **There is no switch to turn it off,** for a deck or for a person, and no "not relevant" button.

## Deviations

1. **The server's records say whether suggestions were found, but not for whom.** Gobbit's rule is to note the person with every such decision. Here that would build a list of every card each person stopped at, also for people who refused statistics. The cost is that support can't look up one person's case.
2. **How strict the suggestions are, and how many there are, can't be changed by a server setting.** The rule is that limits should be adjustable. This one is only right when measured, so changing it means measuring again and releasing.
3. **It adds the first usage count for something that changes nothing.** Until now, besides page visits, only adding, editing, sharing or deleting a card was counted. Now opening similar cards is counted too, for people who allowed statistics. The count says Browse or card page, never which card. On a deck's own web address, every count already shows that address, and this one does too. The permission text stays as it is.
4. **It is not on the roadmap yet.** The last task adds it.

No review findings were skipped.

## Blocking open questions

None.

## Other clarification assumptions (spec.md § Clarifications, all `(assumed)`)

8. Drafts and proposals get no suggestions.
9. There is no "Similar" button in a card's full view; the reader closes it and finds the button in Browse.
10. Phones and large screens get the same button, place and words.
11. The button waits while Browse shows its "That card isn't available here" notice, because they share a place.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `Similar.data`, `.max` | T001 | covered |
| `Similar.maxDistance` | T001, T008 | covered, consistent |
| `Similar.eligible`, `.excludedTypes` | T003 | covered |
| `Similar.source` | T004 | covered |
| `SimilarDecision.event`, `.outcome`, `.reason`, `.fields` | T004 | covered |
| `SimilarEval.cards`, `.labels` | T006 | covered |
| `SimilarEval.gate` | T008 (asserted by T007) | covered |
| `SimilarFilter` | T013 | covered |
| `BrowseLayer` | T014 | covered |
| `SimilarEvent` | T020 | covered |

16 of 16 covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 3 | 10 (1 HIGH, 2 MEDIUM, 7 LOW) | 10 | 0 |
| ponytail-review | 2 | 2 (1 must fix, 1 should fix) | 2 | 0 |
| security-audit | 2 | 1 LOW | 1 | 0 |
| readiness (final analyze) | 2 | 1 LOW | 1 | 0 |
