STATUS: IMPLEMENTED

# 067 Saved cards — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

## Decisions to check

The spec settled these without asking. The maintainer approved them on 2026-12-26.

1. **The page is called "Saved".** People know the word from Instagram and similar apps, and it covers all three labels. "Bookmarks" would name only one of them, and "Collections" is kept free for custom labels later. The offline notice that says "showing saved cards" is reworded so the two don't get confused.
2. **"Bookmarked" is the existing Favorite (the star), not a new label.** A second private bookmark beside the star would do the same job twice. Members see Favorites, Liked and Useful, and everything they marked before this feature is already in the list.
3. **Only cards the member can read right now are listed.** If they leave a deck, or a card is archived or moved somewhere they can't see, it silently leaves Saved, and it returns if access returns. The page shows no counts, because a count could give away a hidden card. The price is that a member may wonder where a card went.
4. **Decks on their own domain are treated differently on each side.** On the main site their cards are listed and open on the deck's domain. On the deck's own domain, Saved shows only that deck's cards, because signing in there gives access to that deck alone.
5. **Saved opens from the menu, not from a button in the bottom bar.** The bar has no room left on phones. It is one tap further away and less visible.
6. **Saved is a list for finding cards, not for managing them.** A row shows the title, card type, deck and the member's labels. Marks are changed on the card itself, and there is no search, sorting or filtering by deck.

## Deviations

1. **Going back from a card returns to Saved.** Until now, the back control always went one level up, to the card's deck. A card opened from Saved is the one exception, so people can go through their list without losing their place. Archiving or deleting such a card also returns to Saved, with Undo offered; everywhere else it still leads to the deck (maintainer's decision, 2026-12-26).

No review findings were skipped.

## Blocking open questions

None.

## Other clarification assumptions (spec.md § Clarifications, all `(assumed)`)

7. Nobody can rename, remove or add a label. A member can still take back their own mark on a card.
8. The most recently marked card comes first. Under a filter, the date of that label counts.
9. The page is in English, like other pages outside a deck. The menu entry follows the language of the deck.
10. The device may show the last loaded list for a moment, or while offline, even if access to a card was lost since. Deck pages already work this way.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `SavedLabel` | T001, T012 | covered, consistent |
| `SavedCard.itemId`, `.title`, `.type`, `.labels`, `.deck` | T001 | covered |
| `SavedQuery.label`, `.cursor`, `.limit` | T001 | covered |
| `SavedPage.data`, `.nextCursor` | T001 | covered |
| `Saved.eligible`, `.markedAt`, `.order` | T003 | covered |
| `Saved.reach` | T004 | covered |
| `SavedList.pageSize` | T006 | covered |
| `SavedSearch.label` | T012, T017 | covered, consistent |
| `CardSearch.back` | T012 | covered |

18 of 18 covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 6 (2 MEDIUM, 4 LOW) | 6 | 0 |
| ponytail-review | 2 | 3 (2 should fix, 1 nice to have) | 3 | 0 |
| security-audit | 2 | 2 LOW | 2 | 0 |
| readiness (final analyze) | 2 | 3 (1 MEDIUM, 2 LOW) | 3 | 0 |
| re-read after publishing | 1 | 2 LOW | 2 | 0 |
| maintainer review | 1 | 1 | 1 | 0 |

`checklists/saved.md` holds 26 unticked questions for the reviewer.

## Next step

Review this PR. Merging it to `main` with `STATUS: READY` lets a machine set up with `/spec-implement-setup` start the implementation.
