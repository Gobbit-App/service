# Review log: Similar cards

## Analyze and fix

**Pass 1** (7 findings, 7 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| F1 | MEDIUM | T001 sets a placeholder cut-off, while the data model said the value comes only from the evaluation | The data model allows a marked placeholder until the run, and forbids merging it |
| C1 | MEDIUM | FR-024 (the permission text stays true) had no task | T020 reads the text against the final event and stops if a sentence is no longer true |
| U1 | LOW | T022 said "where decision events are listed"; there is no such list | `docs/design/search.md` named, with the reason for the missing actor id |
| U2 | LOW | The screenshots need suggestions in the local app, and nothing said where they come from | Real ones with a provider key, else a mocked answer |
| F2 | LOW | The gate before the screens stood only in the Dependencies section, which one task's reader doesn't see | T013 and T014 name T008 |
| F3 | LOW | SC-004 covers the button and the list, but T023 waited only for the button | Waits for T018 too |
| F4 | LOW | D787 said that shared invites drop every other field; they keep the deck | Wording made exact |

**Pass 2** (3 findings, 3 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| F5 | LOW | The gate was said to block T013 onwards, while the checkpoint said all of Phase 3 | Phase 3 and everything after it |
| F6 | LOW | T020 named a file that doesn't hold the permission text | `privacy.ts` only |
| E1 | HIGH | `SimilarEval.gate` was cited only by the test task that asserts it | Cited by T008, which applies it |

**Pass 3**: no findings. Every requirement has a task and every constrained field resolves.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical | 0 | 0 | 0 |
| High | 1 | 1 | 0 |
| Medium | 2 | 2 | 0 |
| Low | 7 | 7 | 0 |

## Ponytail review

Assumed load: decks of up to a few thousand cards in one shared index, and one lookup per card that a reader rests on.

**Pass 1** (2 issues, 2 fixed)

| ID | Severity | Issue | Fix |
|----|----------|-------|-----|
| P1 | Must fix | The query took only five rows from the index. The index may return rows slightly out of order, so a nearer card could be dropped, and the tie-break would not hold | Takes the same number of candidates as search, then cuts off, sorts and limits. A case in T002 |
| P2 | Should fix | The embedding model can be changed by a setting, and the cut-off means nothing for another model. No text said so | Stated in the data model, Risks, and the README and search docs (T022) |

**Pass 2**: clean. Nothing further to remove: no table, job, flag, dependency, service file or new icon.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Must fix | 1 | 1 | 0 |
| Should fix | 1 | 1 | 0 |
| Nice to have | 0 | 0 | 0 |

## Security audit

Focused review of the spec, plan and tasks against the code they reuse. No full audit.

**Pass 1** (1 finding, 1 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | Low | FR-023 promised that a usage record never says which deck. Every usage event carries the site's address, and on a deck's own domain that is the deck | FR-023 and D787 say what the event adds and what goes with every event |

Checked, no finding: the starting card is loaded with the normal item read and its 404; access, reveal and deck filters are inside the query, before the limit; empty answers are identical; a session on a deck's own domain stays in that deck; the operator record and the request log (path and request id) name no person; lookups make no outside or paid call, so they need no limit of their own, like other signed-in reads; suggestions are not stored on the device; visitors and public pages have no route to them; the labelled set is invented.

**Pass 2**: clean.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High / Medium | 0 | 0 | 0 |
| Low | 1 | 1 | 0 |

## Readiness (final analyze)

**Pass 1** (1 finding, 1 fixed)

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| R1 | Low | The measuring guide covered only the button in Browse, not the list on a card page or the API time that T023 asks for | Both added to `quickstart.md` |

**Pass 2**: clean. 25 of 25 functional requirements and 6 of 6 success criteria are traced (SC-006 is read after release); 24 tasks; no constitution conflict beyond the two departures the plan justifies.

| Severity | Found | Fixed | Skipped |
|----------|-------|-------|---------|
| Critical / High / Medium | 0 | 0 | 0 |
| Low | 1 | 1 | 0 |
