# Review log: Saved cards

## Analyze and fix

**Pass 1** (6 findings, 6 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| F1 | MEDIUM | The page (T013) was created before its entries in the route lists (T014), so typecheck and tests would fail between the two | Route lists moved into T013 |
| U1 | MEDIUM | The web may import only types from the shared module, but nothing said where its label list lives; two routes need it | One `saved-search.ts`, typed against the shared labels, owned by T012 and tested by T009 |
| U2 | LOW | T020 said "fix anything T018 finds" | Names the tasks that own such a fault |
| F2 | LOW | T013 and T014 did not name their tests as prerequisites | Added |
| C1 | LOW | "Nothing public" (FR-013) had no named proof | Route class test named in the traceability table |
| F3 | LOW | Traceability named only one of the two files that check the back value | Both named |

**Pass 2**: no findings. Every requirement has a task and every constrained field resolves.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High | 0 | 0 | 0 |
| Medium | 2 | 2 | 0 |
| Low | 4 | 4 | 0 |

## Ponytail review

Assumed load: a member with up to a few dozen decks and a few thousand marks.

**Pass 1** (3 issues, 3 fixed)

| ID | Severity | Issue | Fix |
|----|----------|-------|-----|
| P1 | Should fix | Reopening Saved asks again for every part already loaded. With parts of 20, 1,000 cards mean 50 requests one after the other | Parts of 50, so at most 20 (`SavedList.pageSize`) |
| P2 | Should fix | "Always stale" also repeats all of those on every switch back to the browser tab | Always refetch on opening the page; a tab switch follows the app's usual stale time (D674) |
| P3 | Nice to have | The contract promised cache headers that the sibling routes do not set | Says the headers are the same as theirs |

**Pass 2**: clean. Nothing further to remove: no store, flag, dependency, new component or new icon.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Must fix | 0 | 0 | 0 |
| Should fix | 2 | 2 | 0 |
| Nice to have | 1 | 1 | 0 |

## Security audit

Focused review of the spec, plan and tasks against the code they reuse. No full audit.

**Pass 1** (2 findings, 2 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | Low | The access rule is applied per role over many decks at once. A mix-up would show an owner's view of a deck where the member only reads, and no test had a member with two different roles | Case added to T018 |
| S2 | Low | "No title of an unreadable card appears" could not hold for the copy already on the device, and the spec did not say so | Edge case added and SC-003 made exact; the behaviour is that of every deck page |

Checked, no finding: the way back from a card (four allowed values), the card address passed to the hand-off, the reach of a custom domain session, no decks for the caller, cursor contents, sign-out clearing the device's copy, addresses in analytics, public pages.

**Pass 2**: clean.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High / Medium | 0 | 0 | 0 |
| Low | 2 | 2 | 0 |

## Readiness (final analyze)

**Pass 1** (3 findings, 3 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| R1 | Medium | No test for "asks again each time the page opens" (FR-015, D674) | Case added to T011, traceability row updated |
| R2 | Low | The web's page size was listed with the shared schemas, which T001 builds | Moved to the web values as `SavedList.pageSize`, cited by T006 |
| R3 | Low | D674 promised more than it decided about switching browser tabs | Wording made exact |

**Pass 2**: clean. 17 of 17 functional requirements and 5 of 5 success criteria have tasks; no constitution conflict.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High | 0 | 0 | 0 |
| Medium | 1 | 1 | 0 |
| Low | 2 | 2 | 0 |

## Re-read after publishing

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| A1 | Low | S2 changed SC-003 but left FR-011 and FR-012 absolute, against FR-016 | Both now speak of the list as loaded |
| A2 | Low | READY.md listed two assumptions that were not under Clarifications | Added there, marked `(assumed)` |

Found 2, fixed 2, skipped 0.

## Maintainer review (2026-12-26)

| ID | Finding | Fix |
|----|---------|-----|
| M1 | Archiving or deleting a card opened from Saved led to its deck | It returns to Saved with the same filter (FR-005, D672, T012, T022) |

Following from M1: the page changes before the request finishes, so the shared lifecycle refresh now covers Saved as well (D674, T019, T020).

Accepted as written: a card on its own domain has no way back to Saved, and an open list does not update live when another device changes a mark.
