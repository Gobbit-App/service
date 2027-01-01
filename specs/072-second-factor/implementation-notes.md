# Implementation notes: 072 second step

Unattended run. Assumptions take the most conservative option.

## Decisions and assumptions

- `checklists/security.md` has 33 unticked items. They are reviewer-owned (READY.md "Not confirmed yet"), so the run proceeds without ticking them.
- T001: both variables carry an approval date in plan.md "Needs approval".
- T002: `origin/main` equals the branch base; D718–D734, ADR-104 and migration 0048 are free (only the reservation in `specs/README.md`).
- T052 (manual, real phone) is left unticked for the maintainer.
- Test-first tasks are ticked once the implementation makes them pass.
- T003: Chromium 153 with a CDP virtual authenticator creates and uses a passkey on `http://gobbit-e2e.localhost` (RP ID = that host; tried against a stand-in server, not the full stack), so the passkey e2e uses the main host as is.

## Baseline before any change

- typecheck and unit pass (6682 tests).
- int: 1713 pass, 2 fail already: `apps/api/test/events-notify.int.test.ts` (line 239) and `apps/api/test/waiting-deck.int.test.ts` ("sends a due reminder to its writers").

## Deviations

- T004: the down file is `0048_second_step.down.sql` (the name `src/migrations.ts` loads), not the name in the task.
- T005: there is no shared problem-type list; the type strings and reason enum live in `schemas/second-step.ts`.
- T010: `CurrentUser extends UserIdentity`; users read without a session are typed `UserIdentity`, so no pass state is invented for them.
- T015/T026/T035/T042: `apps/web` has no axe and the repo runs axe only in Playwright. No dependency added; the axe checks for the new screens go into the second-step e2e specs.
- T014: the export's `secondStep` field names are not set by the data model; the int test fixes them (`authenticatorApp`, `passkeys`, `recoveryCodes`, `rememberedDevices`, dates only).
- T012: removing the last method records the removal (with `devicesForgotten`) and also `turned_off`, and sends one mail.
- T017: change mails are English only, like other deckless mails; new recovery codes without a method record `refused`/`no_setup`; removing a missing method is 404 with no event; a confirmation refused as `not_fresh` still counts towards the hourly limit.
- T021: passkeys have no name in the data model, so the list shows "Passkey 1, 2, …" by position. New recovery codes show in the "Recovery codes" section, which takes focus. Any method change also re-reads the decks, for the role in force. Returning to a deck after setup from the notice is left to the notice task.
- T028: a replayed app code does not count towards the 50-wrong pause (it is still counted by the hourly limit). A pass whose session was ended meanwhile answers 401, rolls back and is recorded as `auth.second_step` `refused`/`session_ended`, a reason the plan's table does not list. The recovery-code mail and the pause mail are English only, as the other change mails.
- T029: `GET /invites/preview` is `scoped-ok` but never reads credentials (D174), so it answers a pending person as a stranger instead of `pending`. The route walks in the gate and remember tests treat it so. Production code keeps D174.
- T028: a session revoked while a pass is under way records `auth.second_step` `refused`/`session_ended` (not in the plan's table). A replayed app code counts towards the hourly limit, not the pause.
- T031: a `pending`/`not_fresh` redirect goes through the unsaved-changes guard, as the 401 redirect does, so typed text is never dropped silently. `/sign-in`, `/auth/error`, `/account/reopen`, `/set-password` do not redirect.
- T037: until T039 no share counts as passed (`sharer-role.ts` passes `stepPassed: false`, and ingest tokens are unpassed), so a maintainer's or owner's share in a shared deck is held and a token cannot target private categories. Resolved by T039.
- T037: refusals decided after a weaker `authorize` (surveys, card and category actions) call `authorize` again with the stronger permission, so a lowered person gets `not_set_up`. Handing over throws it after the account check; T055 replaces that line with the recent-step helper.
- T037: heirs, last-owner guards, member lists, invite-creator checks and `managesSharedDeck` stay on the stored role; they grant no reading or action by themselves.
- T038: a step refusal from platform administration or closing an account is recorded only as `auth.second_step_gate` (by `second-step-gate`), not also as `admin.denied` or a refused `account.delete`. Closing checks the step after reading the owned decks and before checking the confirmed choices, so a caller without it learns nothing about a changed plan.
- T055: a platform administrator who maintains a communal deck but has no passed step (so acts as an editor) gets `not_set_up` for a category without `visibility`, since contracts/api.md asks whoever maintains or owns; an administrator whose stored role is editor is not asked. A `visibility` in the body asks everyone, an editor included. The check runs right after the permission, so a missing member, invite, link or category answers the step refusal first; 404 in the contract is the deck one.
- T055: a pass exactly as old as the window still counts. `HEAD` on the administration counts as a write (only `GET` is exempt). Integration tests that move the clock by days now open a new session for the writer.
- T039: a share's `stepPassed` is written only when the session or token had passed and the person has a method. The worker checks the method again, so a share queued before the last method was removed is held.
- T039: making a token locks the user row and re-checks the method before copying the session's pass, so a removal at the same moment cannot leave a passed token.
- T039: `GET /ingest/{id}` leaves `raw.stepPassed` out, so publishers do not learn whether a sharer passed a second step. The shared schema (and so the OpenAPI type) still lists it as optional.
- T039: `ingest-wiring.ts` needed no change. A lowered sharer's poll becomes a text card, as the role in force has no `survey.manage`.
- T040: the notice and `OwnDeckNote` never stack; the second-step one goes first.
- T040: on `not_set_up` only the deck list and deck details are read again, not the queries under a deck, so a refused one cannot refetch itself in a loop.
- T040: administration and closing an account show the message with a "Set up" link where the content or action was; there is no automatic redirect.
- T040: the way back to the deck after setup is a deck or card path kept in memory by the notice, used when the new recovery codes are confirmed and dropped on leaving the page. A reload forgets it. On a deck domain the setup is on the main address, so there is no automatic way back.
- T040: the problem message for `not_set_up` lives in `api/problem-copy.ts` (used by `problem-messages.ts` and the deck-admin errors), not in `query-client.ts`, which only does the refetch.
- T045: `SecondStepUnreadable` is `page` and `SecondStepReset` is `warn`, as the plan says. Both compare the total with its value 10 minutes earlier, as `MailRefused` does, so a single first event fires. The runbook's SQL for the last administrator mirrors FR-024 but records no decision event and sends no mail, so the runbook asks the operator to note it and tell the person; adding a trusted second administrator is offered first.
- T043: a closed account counts as `no_account`: it cannot be mailed, so it could not be told. It can be reset after it is reopened.
- T043: an administrator may reset their own account; it needs the same ten-minute pass and ends their own sessions too.
- T043: a person with only an unfinished app setup has no method (`no_method`); nothing of theirs is touched.
- T043: the ten-minute check comes before the address is looked up, after the administration's own window check (D734).
- T044: after a reset the screen says only that it was done and empties the field; the API answers 204, so nothing is claimed about the mail. The 404 message does not say whether the account or the method is missing. The link uses the `refresh` icon, as `key` is taken by "Waiting decks" and the row is icon only on a phone.
- T042: the axe check is in `e2e/tests/full/second-step-methods.spec.ts` (form and open sheet, nothing sent).
- T048: using a hand-off link now also takes the address lock, so a removal or reset cannot pass between the use of the link and the new session (which would have stayed confirmed, or survived the reset). D728 names the lock for issuing only.
- T046: a hand-off made before the step was turned on still signs in, as a pending session that reaches nothing; only removal and reset void the link.
- T048: a hand-off link or bearer token is not minted from a session that ended while the request ran (a reset or a new password); it answers `session-invalid`. Added after the worker reported the gap.
- T049: the way to the main address shows for anyone with a passkey on a deck domain, not only with passkeys alone (FR-026). The code field stays, as recovery codes must work there.
- T049: the link is the main `/second-step?deck=<slug>&next=<deck path>` (`reason` kept). After the pass, main looks the deck up in the person's deck list and hands off; the address to fall back on comes from that list, never from the link. A deck not in it goes home.
- T049: one exception to "`next` is never `/second-step`": `safeNext` accepts `/second-step?deck=…`, or a person without a session on the main address would lose the deck and card at sign-in (the 2026-12-27 bug). Extra files: `api/session-redirect.ts` (and test), `routes/second-step.tsx`.

## Close-out (T051, converge, review)

- Converge added T056 (privacy notice). After the merge with `main`, a review found two gaps, both fixed: the app-code refusal now mentions the phone's clock, and creating a communal deck needs a recent step. A last converge pass then found no further gap: Converged. T052 (real phone and passkey) is left for the maintainer.
- After the merge: typecheck, lint, format, unit (6941), build:web and budget (128.5 KB) pass. The last full integration run had 1922 passes and 2 failures (`deck-origin` reminder mail, `rate-limits` callback limit), in test files this branch does not change, though `deck-origin` covers the reminder mail and this branch changed that path (`notify.outgoing.ts`, `notify.service.ts`). Both passed three times out of three alone, and the baseline before any change already had two intermittent-looking reminder failures (`events-notify`, `waiting-deck`). Rate-limit tests have failed once now and then on this WSL machine (also `registration-gate`); the cause is not proven, a clock step is suspected. `second-step.int` now jumps a minute into the hour, not to its first millisecond.
- E2E on the merged code: 318 passes and 4 failures: three from the communal-deck fixture, fixed (those specs and the second-step specs then pass, 38), and the offline avatar test in `profile.spec.ts` (`ERR_INTERNET_DISCONNECTED`), which also failed twice before the merge under load and passed 5 of 5 alone; not checked on `main`. The full suite was not run again after the fixes. `post-deploy-probe` needs `NODE_OPTIONS=--require e2e/lib/localhost-dns.cjs` on this machine.
- Ponytail review (security core, access changes, sign-in web code, settings page, migration, notice planning): nothing more to fix.
- Merge with `main` (per-person request limits, admin-only communal decks): creating a communal deck is a platform administrator's power that the spec could not list, so it asks for a recent second step (FR-021, FR-036; the conservative reading). E2E communal admins are set up with a second step in `global-setup.ts`.
