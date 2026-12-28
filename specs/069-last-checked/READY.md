STATUS: IMPLEMENTED

# 069 Last checked date — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

## Decisions to check

The spec settled these without asking. The first ones are the most expensive to change later.

1. **The date is shown as month and year, never as a day.** An import only knows the month, so a day would claim more than anyone said. Readers see "Last checked March 2026" even when somebody pressed "Still correct" yesterday.
2. **In an older deck the list is long on the first day.** No card has been checked yet, so every card published more than six months ago is in it. That is what falling back to the publish date means. There is no number or badge, so nothing nags, but the first visit may feel like a pile of work.
3. **Events, reminders and surveys are left out.** They have dates of their own and end by themselves. They have no "Still correct" and never appear in the list.
4. **Applying an imported update can make a card's date older.** If the update says the information is from May 2024, the card says so too, because its text now comes from there. An update without a month leaves the date alone.
5. **"Still correct" is in plain sight only on cards that are due.** On other cards, or when another action already has that place, it is under "More actions". This keeps a rarely used button off most cards.
6. **A press can't be undone.** A publisher who confirms the wrong card can't bring back the earlier date.
7. **The activity log describes a check as an edit of the "last checked date".** It says who and when. There is no separate "checked" entry to filter by. Readers never see who checked a card, and the card does not read as edited.

## Deviations

1. **The date is separate from the publish date.** The community go-list planned to show readers the publish date as "last verified", and the roadmap's staleness idea planned to renew that same date. This follows the feature description: publishing a card doesn't mean anyone checked its facts.
2. **A list to open, not a morning queue.** The roadmap imagined a daily queue and a comparison with the source page when that changed. The description rules out notifications and source checks, so publishers open the list when they want to.
3. **Six months can't be changed without a release.** The project's rules ask for limits that can be tuned per installation. The description asks for a fixed value, and the plan records the exception.
4. **"Set it to today" is shown as this month.** The exact moment is stored, but readers see only the month (decision 1).
5. **Three card types are left out of "cards"** (decision 3). The description did not mention them.

No review findings were skipped.

## Blocking open questions

None.

## Other clarification assumptions (spec.md § Clarifications, all `(assumed)`)

8. In an import the month is written `as-of: 2026-03`, or "as of" with a space, per card. Plain lists have no such field. January 2000 up to the current month is accepted; anything else is an error on that row.
9. The date comes only from an import or from "Still correct". Both need the right to publish.
10. Publishing a card does not count as checking it.
11. A second press on the same day changes nothing and is not logged again.
12. Members see the date on the card in lists, on the card's page and in its full view. The one-card-at-a-time Browse view shows it only in the full view.
13. Months follow UTC. In the first or last hours of a month a person far from it can see the neighbouring month.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `Item.lastCheckedAt` | T001, T004 | covered, consistent |
| `PublicItem.lastCheckedAt` | T004 | covered |
| `ImportRow.asOf` | T020 | covered |
| `ImportDraft.asOf` | T002, T020 | covered, consistent |
| `ItemEvent.changes` | T009 | covered |
| `ItemListQuery.flag`, `.toCheckOrder` | T016 | covered |
| `LastChecked.staleMonths`, `.checkable`, `.cutoff`, `.due`, `.month` | T002 | covered |

12 of 12 covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 9 (4 MEDIUM, 5 LOW) | 9 | 0 |
| ponytail-review | 2 | 5 (2 must fix, 2 should fix, 1 nice to have) | 5 | 0 |
| security-audit | 2 | 2 LOW | 2 | 0 |
| readiness (final analyze) | 2 | 1 LOW | 1 | 0 |

`checklists/review.md` holds 26 unticked questions for the reviewer.

## Next step

Review this PR. Merging it to `main` with `STATUS: READY` lets a machine set up with `/spec-implement-setup` start the implementation.
