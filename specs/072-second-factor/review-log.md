# Review log: 072 second step at sign-in

## Stage: analyze-and-fix (2 passes)

Pass 1 findings: CRITICAL 0 · HIGH 2 · MEDIUM 2 · LOW 8. All fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| C1 | HIGH | T004 did not cite every constrained field | Each field cited with `data-model.md` and `table.column` |
| F1 | HIGH | Extraction of a share would read a lowered sharer's private categories | The worker uses the role in force of the sharer |
| F2 | MEDIUM | `not_fresh` was counted in two decision events | Counted only by the gate event |
| F3 | MEDIUM | Race between a token exchange or domain hand-off and removing the last method | Both work under the address lock and read the value again |
| U1 | LOW | Return address, hash and invite rules after the prompt were unclear | Spelled out in the contracts |
| U2 | LOW | FR-021 did not say what a waiting session may do | Stated |
| U3 | LOW | Unclear which mark wins when a session has a passed time | A set time always wins |
| U4 | LOW | Setup confirmations and `wrong_in_a_row` | Stated whether a wrong setup code counts |
| U5 | LOW | How the web app starts when `GET /me` is refused as waiting | Added to the UI contract |
| T1 | LOW | The variable name used another word than the feature | Now `SECOND_STEP_KEY` everywhere |
| U6 | LOW | T010, T011 and T037 missed files they must change | Files named |
| U7 | LOW | The gate did not say how it treats `ing_` share tokens | Stated |

Skipped: none.

## Stage: ponytail-review (1 pass)

Must fix 1 · Should fix 1 · Nice to have 0. Both fixed.

| # | Finding | Fix |
|---|---------|-----|
| 1 | No task told the share token path whether its person has a second step, so direct publishing would stop for everyone or for no one | T037, D729 and the plan name the repository and the function that set it |
| 2 | `mainUrl` and `passkeyHere` in the answers repeated what the web app already knows | Removed from the contracts; the web app uses its own host helper |

## Stage: security-audit (1 pass)

Focused design review of the spec, plan, contracts and tasks (guidance mode, no full audit). No code exists yet to test.

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | MEDIUM | A person was not told when someone used up their code tries and app codes paused; that means someone else is past the first step | A mail at the pause (FR-007, D726, T025, T028) |
| S2 | LOW | The accepted risk of setting up the first method with an ordinary session did not name a signed-in device left open | Named in the assumptions and the plan's risks |
| S3 | LOW | No test for a passkey of another person, or an answer from another origin | Added to T025 |
| S4 | LOW | The sign counter rule did not cover passkeys that always send 0 | 0 after 0 is accepted, any other non-increase is refused (D724, T025) |
| S5 | LOW | An administrator reset left push subscriptions of the person's devices | The reset deletes them (FR-024, D730, T041) |
| S6 | LOW | Share tokens after a reset were not mentioned | They can only propose; the reset mail names them (FR-024, T041) |

Checked and not raised:

- Session fixation: the session token is random and stored hashed.
- Locking a person out by wrong codes: needs the first step, and passkeys keep working.
- A new route that nobody classified: the gate refuses it.
- Replayed or parallel codes; the sealed key is bound to its person.
- Codes and keys in events, mails or exports: none.
- Existence of admin pages: still 404 for others.
- A waiting session on a public page: it is ignored there, so the redirect for members cannot tell that the person is in the deck.

Totals: 6 found, 6 fixed, 0 skipped.

## Stage: readiness

Pass 1 findings: 2, both fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| R1 | HIGH | Six columns had no citation in a task: `created_at` of three tables, `last_used_at` of two, `passkeys.id` | Cited in T004 |
| R2 | LOW | FR-024 did not say what happens to share tokens after a reset, though T041 tests it | Added to FR-024 |

Final check of this stage: 52 tasks, FR-001 to FR-032 all have tasks, every column and input field of the data model is cited, D718 to D732 are all recorded, every existing file named by a task exists.

## Stage: remember a device, 2026-12-31 (2 passes)

The maintainer asked for a device to be remembered for 14 days and approved `SECOND_STEP_KEY`. Added: FR-033, FR-034, D733, the table `remembered_devices`, T053, and parts of T004, T005, T009, T010, T012–T015, T017–T019, T021, T026–T031, T041, T043 and T046. The addition was reviewed for consistency, size and security by its author, in guidance mode; then by a second reviewer (M4, M5); no full audit.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| M1 | MEDIUM | A remembered session would count as fresh, so a stolen device could remove the methods | The time of the real pass is copied, not the current time (D733, T053) |
| M2 | MEDIUM | A pass under way could leave a remembered device after all sessions were ended | Sessions end first, devices second; the pass writes only while its session is not revoked (D733, T010, T028, T053) |
| M3 | LOW | Forgetting on a new password, a closed account, a lost domain or signing out everywhere was not recorded with a count | The functions that end sessions return both counts; the events carry it (plan Accountability, T010, T030) |
| M4 | MEDIUM | SC-003 still promised that a mailbox alone never gets in, against FR-033 | SC-003 excepts a remembered device |
| M5 | LOW | T010 did not name the callers to change; the race of a remembered sign-in with ending the sessions had no test; FR-031 and FR-032 had no row in the plan's table | Files named, race added to T053, rows added |

Skipped: none. Left out on purpose: a list of single devices, a mail when a device is remembered, a time that extends itself.

Final check: 53 tasks, FR-001 to FR-034 all have tasks, every column and input field of the data model is cited, D718 to D733 are all recorded. The approval date is in the plan.

## Stage: recent second step for sensitive changes, 2026-12-31 (1 pass)

The maintainer asked that platform administrators changing communal deck settings, and deck administrators making sensitive changes, need a recent second step, with four or eight hours open. Added: FR-035, FR-036, SC-010, D734, T054, T055, the table "Sensitive changes" in contracts/api.md, and parts of T002, T011, T026, T032–T034, T046, T047 and T049. The design was read by a second reviewer before it was written; no full audit.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| N1 | HIGH | Handing over a deck checks only reading and the account, so an owner without a second step could still give the deck away; T033 even read as if that should work | The helper refuses it (D734, FR-035, T054); T033 reworded |
| N2 | MEDIUM | Closing the account would have been a way around "delete the deck" with an old pass | The same four hours (FR-022, T055) |
| N3 | MEDIUM | On a deck domain a person with only passkeys could have been sent back with the old time | The main address asks also in a passed session (US5 scenario 5, T046, T049) |
| N4 | LOW | The seeded local session would stop working for sensitive changes after four hours | Its time is set on every seed run (T011) |

Skipped: none. Left out on purpose: a separate time for administrators, a server setting for the four hours, repeating the refused change by itself.

Final check: 55 tasks, FR-001 to FR-036 all have tasks, D718 to D734 are all recorded.

## Stage: automated review of the pull request, 2026-12-31 (2 passes)

Five findings of the automated review on the pull request, each checked against the code. P5 came from the review of the first four fixes. A second reader also found the text of a held share, the record of a notice not sent, and tests in the wrong tier missing from the plan and tasks; all three were added.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| P1 | HIGH | A share token made before the first method counted as passed as soon as the person had one | The token remembers whether its session had passed; the stored share carries it to the worker (D729, FR-023, FR-024, T034, T039) |
| P2 | HIGH | Notices went out by the stored role, with the titles of private cards | The audience uses the role in force; the owner fallback is defined (D721, FR-017, T033, T037) |
| P3 | MEDIUM | A new category could be made public with an old pass | `visibility` in the body is asked (contracts/api.md, FR-035, T054) |
| P4 | LOW | Handing over would have asked a co-owner for the second step before refusing them | The helper runs after the check of the account (D734, T054, T055) |
| P5 | HIGH | A reminder already planned was sent without looking at the audience again | `reminderOutgoing` checks it again, as event notices do (D721, T033, T037) |

Skipped: none.

Final check: 55 tasks, FR-001 to FR-036 all have tasks, D718 to D734 are all recorded.

## Stage: setting for the time of sensitive changes, 2027-01-01 (1 pass)

The maintainer approved `SENSITIVE_SECOND_CHECK_WINDOW`, default four hours, and with it settled the open choice between four and eight. It replaces the constant. The stage of 2026-12-31 had left such a setting out on purpose; that no longer holds. Changed: FR-022, FR-035, FR-036, SC-010, D734, "Needs approval", and T001, T006, T011, T032, T034, T047, T054 and T055. Checked by its author; no full audit.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| W1 | MEDIUM | The name has no unit, so a value meant as minutes or seconds would have made the window days long without a sign | Whole hours, 1 to 24; anything else stops the start (T006) |

Also corrected: T006 no longer edits `infra/docker-compose.production.yml`. That file is layered on `docker-compose.yml`, whose shared environment passes both variables. T006 is no longer parallel, since it uses the default from T005.

Skipped: none.

Final check: 55 tasks, FR-001 to FR-036 all have tasks, D718 to D734 are all recorded.
