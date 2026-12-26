# Review log: Last checked date

## Analyze and fix

**Pass 1** (8 findings, 8 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| I1 | MEDIUM | A test file had one name in the plan's traceability table and another in the tasks | Same name in both |
| U1 | MEDIUM | Editing a preview row dropped the error of a bad month, so the card would be imported without its date | The month is checked with the card limits, so it is found again after an edit (D693, T018, T020) |
| C1 | MEDIUM | The plan named a performance goal that no task proved | Goal removed; the list is the plain card list with one more condition |
| F1 | MEDIUM | T007 and T008 did not name the tasks they depend on | Added |
| F2 | LOW | T022 named the dry run instead of the preview row, and T012 had a needless dependency | Corrected |
| I2 | LOW | The plan's source tree was out of step with the tasks | Aligned |
| U2 | LOW | The contract's list table lacked 401 and 404 | Added |
| U3 | LOW | Phase 4 had no checkpoint | Added |

**Pass 2** (1 finding, 1 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| C2 | LOW | SC-002 was missing from the traceability table | Added to the row of FR-002 |

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High | 0 | 0 | 0 |
| Medium | 4 | 4 | 0 |
| Low | 5 | 5 | 0 |

## Ponytail review

Assumed load: decks of hundreds to low thousands of cards, a few publishers each.

**Pass 1** (5 issues, 5 fixed)

| ID | Severity | Issue | Fix |
|----|----------|-------|-----|
| P1 | Must fix | The mark read the card and then wrote it. Two presses at once would both write and log, and a card archived in between would still be marked | State and day are decided on the locked row, in the transaction that writes (D690, T010); both cases tested in T005 |
| P2 | Must fix | "The current month" read once when the import schema loads would make a server started in November refuse December | Read from the clock at each check (`ImportDraft.asOf`), tested in T018 |
| P3 | Should fix | Applying a dated text proposal to an event would give it a date nobody can renew | Copied only to types that can be checked (FR-011, D693, T019, T021) |
| P4 | Should fix | The list ascends, but the cached list helper places changed cards newest first | Replaced in place, removed when archived or deleted (T015, T017) |
| P5 | Nice to have | The list did not say what filtering by a left-out type gives | An empty page (contract, T014) |

**Pass 2**: clean. Nothing further to remove: no table, index, job, permission, dependency or new log kind.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Must fix | 2 | 2 | 0 |
| Should fix | 2 | 2 | 0 |
| Nice to have | 1 | 1 | 0 |

## Security audit

Focused review of the spec, plan and tasks against the code they reuse. No full audit.

**Pass 1** (2 findings, 2 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | Low | The contract promised 403 only for a card the member can read. The shared loader checks the right first, so a hidden card also answers 403. That is the better rule, since the answer is then the same for every card, but it was neither written nor tested | Contract corrected, case added to T005 |
| S2 | Low | The list service answers `status=deleted` and `status=upcoming` before it looks at the flag, so the flag's own right and status check would be skipped for those two | The flag is decided first (T016), both cases in T014 |

Checked, no finding: the server alone picks the moment; no other route takes the date; import tokens can't reach the import or the mark; requests from other sites; custom domain sessions; cards in hidden categories; exact fields of public answers; stored public pages after a mark and after a merge; import errors do not repeat the value; the month pattern has a fixed length; repeated presses.

**Pass 2**: clean.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High / Medium | 0 | 0 | 0 |
| Low | 2 | 2 | 0 |

## Readiness (final analyze)

**Pass 1** (1 finding, 1 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| I3 | LOW | The plan's summary of D693 still had the merge rule from before P3 | Same rule as research.md and FR-011 |

**Pass 2**: no findings. All 18 requirements and 6 success criteria are traced, all 12 constrained fields resolve.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High / Medium | 0 | 0 | 0 |
| Low | 1 | 1 | 0 |
