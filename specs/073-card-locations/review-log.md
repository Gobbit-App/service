# Review log: Card locations

## Analyze and fix

**Pass 1** (6 findings, 6 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| E1 | HIGH | Tasks cite `HomeArea.label`, `HomeArea.lat` and `HomeArea.lng`, but the data model never used that name | The data model states the names its fields are cited by |
| U1 | MEDIUM | FR-020 wants the prompt in review too; no task built it and one test said the opposite | Built in T043, tested in T041 |
| I1 | MEDIUM | The traceability table names an editor test for FR-007 that no task wrote | Added to T015 |
| D1 | MEDIUM | T035 changes the link editor without a sibling or screenshots (constitution X) | Both added |
| I2 | LOW | The plan's source tree missed files that tasks change | Aligned |
| B1 | LOW | T013 was unclear about archived, deleted and discarded cards | Reworded |

**Pass 2** (1 finding, 1 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| I3 | LOW | Plan and T037 named a CSV test file that doesn't exist; the CSV cases are in `parse-notes.test.ts` | Named the existing file |

**Pass 3** (mechanical coverage check only; the full re-read is under Readiness): clean. All 32 requirements and 8 success criteria are in the traceability table, every constrained field is cited by an implementing task, and no task depends on a later one.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High | 1 | 1 | 0 |
| Medium | 3 | 3 | 0 |
| Low | 3 | 3 | 0 |

## Ponytail review

Assumed load: decks of hundreds to low thousands of cards, an import of several hundred at once, one worker.

**Pass 1** (4 issues, 4 fixed)

| ID | Severity | Issue | Fix |
|----|----------|-------|-----|
| P1 | Must fix | Deleting a deck, or closing an account, leaves its cards as they were. The sweep would go on sending their texts to the service and spend the daily limit on them | Only cards that aren't deleted, in decks that aren't deleted (data model "Who writes a location", T013, T019) |
| P2 | Must fix | Coordinates from a shared pin become the address the service answers. That address may be longer than a location's text, so the database would refuse the write, and the card would be looked up again for good | Cut to the text's limit; the exception is now written in the data model and tested in T013 |
| P3 | Should fix | T028 tests an address that is too long, but nothing said what should happen with it | It is left out, never cut, and the next source is tried (data model, T028) |
| P4 | Nice to have | `Limits.searchText` was a second name for the length of `Location.text` | Removed |

**Pass 2**: nothing more found here; a side effect of the P2 fix was found later (F1, Readiness). The design adds no table, queue at the write paths, permission or package.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Must fix | 2 | 2 | 0 |
| Should fix | 1 | 1 | 0 |
| Nice to have | 1 | 1 | 0 |

## Readiness

**Final analyze** (2 findings, 2 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| F1 | MEDIUM | An event found with bare coordinates as its location would get an address in the stored copy only. The two texts would differ and the position would never be shown (FR-003) | The replacement doesn't apply to events (data model, D748, T013) |
| F2 | LOW | The plan counted five design documents to update, T048 names seven | The plan points to T048 |

Coverage after the fixes: 32 of 32 requirements, 8 of 8 success criteria, every constrained field.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High | 0 | 0 | 0 |
| Medium | 1 | 1 | 0 |
| Low | 1 | 1 | 0 |

## PR review

**Comments on the draft PR** (2 findings, 2 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| H1 | HIGH | An old event with a location text answered `null`, so the editor's field would open empty and a title edit could remove the text | It answers its own text as kept text; sending that text again changes nothing (data model, D736, T008, T011, T015) |
| M1 | MEDIUM | "Not relevant" was offered on events, where the server refuses it while the event has a text | Events don't offer it; "Keep as text" ends the prompt (FR-020, D751, T041, T043) |

## Security audit

Not run: the maintainer chose to leave it out for this feature.
