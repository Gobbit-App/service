STATUS: IMPLEMENTED

# 066 Like and useful — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

## Decisions to check

The spec settled these without asking. Changing one after implementation costs the most.

1. **Members only.** Only members of the deck can react, in any role. Visitors to a public deck can't, because any interaction needs a registered user.
2. **Totals are not public.** Visitors see neither buttons nor numbers on public pages. This can be added later without changing stored data.
3. **Nobody sees who reacted,** not even owners or the card's author, so people can react freely. In a two-member deck a total still gives it away; that is accepted.
4. **Reactions stay counted when a member leaves,** so totals don't drop when people move on. They go only when the account is erased.

## Deviations

1. **Visitors can't react.** The roadmap's Phase 14 intro said "members and visitors". The later go-list says any interaction needs a registered user, so the later one was followed, and the roadmap is corrected in this PR.
2. **This came before go-list item G12.** G12 is not needed for the first release, so it moved to the very end of the list, as the maintainer asked.

No review findings were skipped.

## Blocking open questions

None.

## Other clarification assumptions (spec.md § Clarifications, all `(assumed)`)

5. Shared and communal decks only, never personal decks.
6. Totals don't affect search, order or recommendations.
7. A reaction can be taken back at any time by pressing the button again.
8. A member can give one card both a like and a useful.
9. People can react to their own cards.
10. There is no limit. A member can hold at most two reactions per card, and unusual volume is watched.
11. The buttons have a row of their own on the card, with words always visible.
12. Offline, totals show as last loaded and the buttons say they need a connection.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `item_reactions.item_id` | T003, T016 | covered, consistent |
| `item_reactions.user_id` | T003 | covered |
| `item_reactions.kind` | T003 | covered |
| `item_reactions.created_at` | T003 | covered |

4 of 4 fields covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 9 (5 MEDIUM, 4 LOW) | 9 | 0 |
| ponytail-review | 2 | 2 (1 should fix, 1 nice to have) | 2 | 0 |
| security-audit | 2 | 2 LOW | 2 | 0 |
| readiness (final analyze) | 1 | 0 | 0 | 0 |
| re-read after publishing | 1 | 2 LOW | 2 | 0 |

`checklists/reactions.md` holds 24 unticked questions for the reviewer.

## Next step

Review this PR. Merging it to `main` with `STATUS: READY` lets a machine set up with `/spec-implement-setup` start the implementation.
