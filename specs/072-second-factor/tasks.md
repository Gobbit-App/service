# Tasks: Second step at sign-in

**Input**: Design documents from `/specs/072-second-factor/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/ui.md

**Tests**: written first in each phase. Tiers: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]`.

**Organization**: by user story. US1, US2 and US3 ship together (one PR): each alone would either protect nothing or lock people out of their tools.

## Format: `[ID] [P?] [Story] [tier] Description`

- **[P]**: different files, no open dependency
- Field rules are cited as data-model.md `table.column` and not repeated here
- UI tasks copy the sibling named in contracts/ui.md and end with screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the sibling

---

## Phase 1: Setup

- [X] T001 **Gate.** Read "Needs approval" in `specs/072-second-factor/plan.md`. If `SECOND_STEP_KEY` or `SENSITIVE_SECOND_CHECK_WINDOW` has no date in "Approved on", report STATUS: blocked and halt the whole run (constitution VII). Nothing else may start before this
- [X] T002 Check on `origin/main` that D718–D734, ADR-104 and migration `0048` are still free; renumber in `specs/072-second-factor/` and `specs/README.md` if not
- [X] T003 Add `@simplewebauthn/server` to `apps/api/package.json` and `uqr` to `apps/web/package.json` with pnpm. Try Chrome's virtual authenticator against the e2e stack's main address over http (`e2e/`); if the browser refuses, record in `specs/072-second-factor/implementation-notes.md` which host the passkey e2e uses instead

---

## Phase 2: Foundational (blocks all stories)

- [X] T004 Create `packages/db/src/schema/second-step.ts` (five tables) and change `packages/db/src/schema/sessions.ts`, `magic-links.ts`, `ingest-jobs.ts`, `ingest-tokens.ts`; generate `packages/db/migrations/0048_second_step.sql` and write `packages/db/migrations/down/0048_second_step.sql`. Constraints from data-model.md: `authenticator_apps.user_id`, data-model.md `authenticator_apps.key_sealed`, data-model.md `authenticator_apps.confirmed_at`, data-model.md `authenticator_apps.last_step`, data-model.md `authenticator_apps.wrong_in_a_row`, data-model.md `authenticator_apps.last_used_at`, data-model.md `authenticator_apps.created_at`, data-model.md `passkeys.id`, data-model.md `passkeys.user_id`, data-model.md `passkeys.credential_id`, data-model.md `passkeys.public_key`, data-model.md `passkeys.sign_count`, data-model.md `passkeys.transports`, data-model.md `passkeys.last_used_at`, data-model.md `passkeys.created_at`, data-model.md `recovery_codes.user_id`, data-model.md `recovery_codes.code_hash`, data-model.md `recovery_codes.used_at`, data-model.md `recovery_codes.created_at`, data-model.md `passkey_challenges.session_id`, data-model.md `passkey_challenges.purpose`, data-model.md `passkey_challenges.challenge`, data-model.md `passkey_challenges.expires_at`, data-model.md `remembered_devices.token_hash`, data-model.md `remembered_devices.user_id`, data-model.md `remembered_devices.domain_id`, data-model.md `remembered_devices.passed_at`, data-model.md `remembered_devices.expires_at`, data-model.md `sessions.second_step_at`, data-model.md `magic_links.second_step_at`, data-model.md `ingest_tokens.second_step_at`, data-model.md `ingest_jobs.auto_publish`
- [X] T005 [P] Add the constants of data-model.md "Input limits" to `packages/shared/src/limits.ts` and create `packages/shared/src/schemas/second-step.ts` with every body and answer in contracts/api.md: data-model.md `SecondStepCode.code`, data-model.md `SecondStepCode.remember`, data-model.md `PasskeyAnswer.credential`, data-model.md `PasskeyAnswer.remember`, data-model.md `SecondStepReset.email`; the problem type in the shared problem list
- [X] T006 Add `SECOND_STEP_KEY` to `apps/api/src/env.ts` with a case in its test (sibling `LOG_HASH_KEY`), to `infra/docker-compose.yml` (production layers on it, so its overlay needs nothing), `infra/docker-compose.e2e.yml`, both env tables in `README.md`, `infra/README.md`, and `CHANGELOG.md` (**Action required**). Add the optional `SENSITIVE_SECOND_CHECK_WINDOW` (plan.md "Needs approval"; its default constant comes from T005) to the same places except the e2e file, with its own `CHANGELOG.md` entry that is not marked, and test cases: missing and empty give 4, `1` and `24` are accepted, `0`, `25`, `1.5` and `4h` are refused
- [X] T007 [P] [unit] `apps/api/src/second-step/totp.test.ts` (RFC 6238 vectors, one step either side, a step not greater than the last is refused), `seal.test.ts` (round trip; another user id, another key or a changed byte fails), `recovery-codes.test.ts` (count, form, spaces, dashes and case ignored)
- [X] T008 Create `apps/api/src/second-step/totp.ts`, `seal.ts`, `recovery-codes.ts` (D722, D723, D725; data-model.md `authenticator_apps.key_sealed`)
- [X] T009 Create `apps/api/src/repositories/second-step.repo.ts`: methods, codes, prompts, remembered devices, conditional updates (data-model.md `recovery_codes.used_at`, data-model.md `authenticator_apps.last_step`, data-model.md `passkey_challenges.expires_at`, data-model.md `remembered_devices.expires_at`). Delete expired devices in `apps/api/src/jobs/prune-sign-ins.ts` with a `devicesDeleted` count in `auth.prune` (`auth.events.ts`, wiring in `worker.ts`), covered in `prune-sign-ins.test.ts` and `apps/api/test/prune-sign-ins.int.test.ts`
- [X] T010 Extend `findActiveByTokenHash` in `apps/api/src/repositories/sessions.repo.ts`, `apps/api/src/middleware/session-auth.ts` and `CurrentUser` in `apps/api/src/types.ts` with `secondStepAt`, `hasMethod` and `stepPassed` (= `secondStepAt` is set) (D719; data-model.md `sessions.second_step_at`); in the same repository, `revokeAllForUser` and `revokeForDomain` end the sessions first and then delete the remembered devices, in one transaction, and return `{ sessions, devices }`; change the callers `auth.service.ts` (two), `account.service.ts` and `domains.service.ts` in `apps/api/src/services/` and the doubles in `account.service.test.ts` and `domains.service.test.ts`; `auth.password_set`, `account.delete` and `domain.sessions_ended` gain `devicesForgotten` in `auth.events.ts`, `account.events.ts` and `domains.events.ts`, with their tests (D733, plan Accountability; data-model.md `remembered_devices.user_id`, data-model.md `remembered_devices.domain_id`); update the `CurrentUser` literals in the existing unit tests (typecheck lists them)
- [X] T011 Let test sessions count as passed unless a test asks otherwise: factories in `apps/api/test/helpers.ts` and the smoke session in `packages/db/seed/owner.ts` (local only), whose time is set to now on every seed run, also when the row exists: when the window is over `api.http` needs `pnpm db:seed` again for sensitive changes (D734)

**Checkpoint**: typecheck, unit and int pass; nothing has changed for anyone.

---

## Phase 3: User Story 1 — Set up a second step (P1)

**Goal**: add and remove an app and passkeys, get recovery codes.

**Independent Test**: with a fresh account set up both, see them listed, remove one.

### Tests first

- [X] T012 [P] [US1] [unit] `apps/api/src/services/second-step.service.test.ts`: every outcome and reason of `auth.second_step_change`; ten-minute rule with and without a method; `devices_forgotten` when asked for, and `devicesForgotten` on each removal; a failed mail does not undo the change; no code, key or address in any event
- [X] T013 [P] [US1] [int] `apps/api/test/second-step.int.test.ts`: app setup, wrong code turns nothing on, a second start replaces the first; passkey added with a software authenticator in `apps/api/test/`; ten at most, also in parallel; codes only for the first method; replacing codes ends the old ones; removing someone else's passkey is 404; removing the last method clears codes, all confirmed sessions, the `second_step_at` of all share tokens and unused hand-off links; removing any method, also not the last, deletes the remembered devices; `DELETE /me/second-step/devices` deletes only the caller's, on every address, needs no fresh step and leaves sessions open; the status counts only those not expired; `Cache-Control: no-store`; bearer refused; setup confirmations count towards the hourly limit
- [X] T014 [P] [US1] [int] Add the `secondStep` section to `apps/api/test/account-export.int.test.ts`: dates only, remembered devices included, never a key, code or token hash
- [X] T015 [P] [US1] [unit] `apps/web/src/settings/SecondStepPage.test.tsx`: the three sections, setup, codes shown once and not in the saved query cache, wrong code, no passkey support, offline, confirm text for the last method with and without `required`, remembered devices shown only when there are any and forgotten with one action, axe

### Implementation

- [X] T016 [US1] Create `apps/api/src/second-step/passkeys.ts` over `@simplewebauthn/server` (D724; data-model.md `passkey_challenges.challenge`, data-model.md `passkeys.credential_id`)
- [X] T017 [US1] Create `apps/api/src/services/second-step.service.ts` and `second-step.events.ts`: status, set up, remove, replace codes, forget remembered devices (D733); address lock then user row lock, limits, mail after commit (D725–D727; data-model.md `passkeys.user_id` for the limit of ten, data-model.md `authenticator_apps.confirmed_at`); removing the last method also clears data-model.md `ingest_tokens.second_step_at`; mail texts in `apps/api/src/mail/copy.ts` and `templates.ts`, the one about the first method with the line on older share tokens (FR-023)
- [X] T018 [US1] Create `apps/api/src/routes/second-step.ts` with the `/me/second-step` routes, classify them in `apps/api/src/access/route-scope.ts`, wire them, run `pnpm api:openapi`
- [X] T019 [US1] Classify the five tables in `apps/api/src/privacy/personal-data.ts`; add `secondStep` to the export schema in `packages/shared`, `apps/api/src/repositories/account-export.repo.ts` and `apps/api/src/services/export.service.ts`
- [X] T020 [P] [US1] Create `apps/web/src/lib/passkey.ts` with its test: support check, create, get, with the browser's JSON helpers (D724)
- [X] T021 [US1] Create `apps/web/src/routes/settings_.second-step.tsx` and `apps/web/src/settings/SecondStepPage.tsx` (contracts/ui.md rows 2–5; QR from `uqr`, D731), English and Hebrew; add the path to `apps/web/src/i18n/reader-frame.ts` and `apps/web/src/analytics/catalogue.ts` with their tests. Screenshots compared with `/settings/profile`: no method, app setup, codes, both methods with remembered devices, confirm sheet
- [X] T022 [US1] Create `apps/web/src/settings/SecondStepSection.tsx` and place it in `apps/web/src/profile/ProfilePage.tsx`; not on a deck domain. Screenshots compared with `PasswordSection`

**Checkpoint**: methods can be managed. Do not deploy without US2.

---

## Phase 4: User Story 2 — Pass the second step when signing in (P1)

**Goal**: a session of a person with a method reaches nothing until the step is passed.

**Independent Test**: sign in by link, password and Google with a method; nothing opens before the code, and `next` is kept.

### Tests first

- [X] T023 [P] [US2] [int] `apps/api/test/second-step-gate.int.test.ts`: with a pending session walk every entry of `ROUTE_CLASSES`: refused with `pending`, or answered as signed out on `anon`, `auth` and `main-only`, or on `PENDING_ROUTES`; an unclassified route is refused; a pending member on a public page is treated as a stranger; an `ing_` token on `POST /ingest` is not a session and is never pending; the gate event has outcome `required`
- [X] T024 [P] [US2] [int] `apps/api/test/second-step-sign-in.int.test.ts`: mail link, password, password reset, Google, invite and reopening each open a pending session; an open session on another device becomes pending; a token made from a confirmed session is confirmed and stops when the step is turned off; an older token becomes pending; an exchange that races with removing the last method leaves no confirmed token
- [X] T025 [P] [US2] [int] Add to `apps/api/test/second-step.int.test.ts`: each method passes; a code or recovery code used twice, also in parallel, passes once; one answer for every bad code; ten an hour for each kind and the count survives the refusal; pause at 50, one mail about it and what lifts it; a passkey works in both cases; someone else's passkey and an answer made for another origin or relying party are refused; a counter that goes back is refused, 0 after 0 is not; a prompt works once, for five minutes, in its own session and for its purpose only; an unreadable key gives `unreadable` and the common answer
- [X] T053 [P] [US2] [int] `apps/api/test/second-step-remember.int.test.ts` (D733) and `apps/api/src/lib/cookies.test.ts` for the cookie on both kinds of host:
  - with `remember`, after an app code, a passkey and a recovery code, the next sign-in by link, password, Google and invite is passed, and the walk of T023 with the device cookie gets through; without `remember`, no cookie and the next sign-in is pending
  - the cookie is ignored when it belongs to another person, was made on another address, is unknown, or 14 days have gone by; signing in does not move the end; signing out keeps the device
  - `second_step_at` is the time of the real pass: every † route and the administrator reset answer `not_fresh` from a remembered session
  - a bearer session never uses the cookie; another person who remembers the same browser replaces the first
  - forgotten after a password reset, sign out everywhere, closing the account and a failed domain; a pass with `remember` that races with sign out everywhere or with removing the last method leaves no device and no passed session; a sign-in on a remembered device that races with either leaves no passed session
  - events: `passed` with method `remembered_device`, `remembered`, `devices_forgotten` with `signed_out_everywhere` only when there were any, `devicesForgotten` on the events for a password set, an account closed and a failed domain; no token or hash in any
- [X] T026 [P] [US2] [unit] `apps/web/src/account/SecondStepScreen.test.tsx`: each combination of methods, the toggle off at first and sent with either method, wrong code, 429, sign out, unsafe `next` ignored, `next` never `/second-step` itself, axe; and `apps/web/src/api/query-client.test.ts`: `pending` and `not_fresh` go to the page once, also when the first `GET /me` answers `pending`; a mutation answered `not_fresh` goes there too and is not sent again; drafts are kept; a token in the hash never reaches `next`
- [X] T027 [P] [US2] [e2e:full] `e2e/tests/full/second-step-methods.spec.ts`: passkey set up and used through Chrome's virtual authenticator; recovery code sign-in and replacing the app; remember the device, sign out, sign in without being asked, forget it in the settings, be asked again; sign-in by password with `next` kept

### Implementation

- [X] T028 [US2] Add verify, passkey options, passkey answer, remembering the device and the mail at the pause to `apps/api/src/services/second-step.service.ts` (D722, D724–D726; data-model.md `authenticator_apps.wrong_in_a_row`, data-model.md `passkeys.sign_count`, data-model.md `passkey_challenges.purpose`), and their routes to `apps/api/src/routes/second-step.ts`; the pass updates the session only while it is not revoked, and the device row is written in the same transaction (D733; data-model.md `remembered_devices.token_hash`, data-model.md `remembered_devices.passed_at`); the device cookie in `apps/api/src/lib/cookies.ts` (sibling `googleAttemptCookie`); run `pnpm api:openapi`
- [X] T029 [US2] Create `apps/api/src/middleware/second-step-gate.ts` with `PENDING_ROUTES` (D720) after `session-auth` in the app wiring; the problem and its reason in `apps/api/src/errors/http-errors.ts`, recorded in one place (sibling `scopeReason`). In `apps/api/src/middleware/session-auth.ts`, turn a pending cookie session with a valid device cookie into a passed one before the gate, through one method of `second-step.service.ts` (D733)
- [X] T030 [US2] In `exchangeForBearer` in `apps/api/src/services/auth.service.ts`, read the session's timestamp again and open the bearer session in one transaction under the address lock (D728). In `logoutAll`, record `devices_forgotten` with `signed_out_everywhere` when there were any (D733)
- [X] T031 [US2] Create `apps/web/src/routes/second-step.tsx` and `apps/web/src/account/SecondStepScreen.tsx`; the redirect in `apps/web/src/api/query-client.ts`, also for a `pending` answer to the first `GET /me` (D731, contracts/ui.md "Behaviour"); the path in `apps/web/src/api/session.ts`, `apps/web/src/i18n/reader-frame.ts` and `apps/web/src/analytics/catalogue.ts` with their tests. Screenshots compared with `SetPasswordScreen`: app and passkey, app only, wrong code, each with the toggle

**Checkpoint**: SC-003 holds: the walk over all routes passes.

---

## Phase 5: User Story 3 — Deck tools need a second step (P1)

**Goal**: without the step, a maintainer or owner of a deck that is not personal is an editor there.

**Independent Test**: every deck tool is refused for an owner without a method; all are back after setup.

### Tests first

- [X] T032 [P] [US3] [unit] `apps/api/src/access/authorize.test.ts`: every permission × stored role × deck kind × passed or not equals the editor's row when lowered; `apps/api/src/access/held-role.test.ts`: only the callers listed in D721 use `heldRole`; `apps/api/src/access/platform-admin.test.ts`: 404 for others, 403 `not_set_up` for an administrator, and `not_fresh` after the window on every method but GET; `packages/shared/src/reminders/dismissers.test.ts`: the owner fallback with and without lowered owners
- [X] T033 [P] [US3] [int] `apps/api/test/second-step-role.int.test.ts`: private-category cards missing from the deck, search, Ask, Saved, pending, coming up, an ingest job and the account export; the categories offered to the extraction of a lowered sharer's share are an editor's; `heldRole` only when lowered; deck create answers with the role in force; promotion, link invite, a hand-over to someone without a method and an invite made earlier by a now lowered owner still work; a lowered owner cannot hand over the deck; `lowered` recorded when the deck is opened; a personal deck is unaffected; a lowered maintainer gets no reminder or event notice about a card only in private categories, by plan or by a delivery already planned, and still gets one about a card an editor may see; each one left out is recorded once as `ineligible`; with every owner lowered such a reminder notifies nobody, is not sent later, and is in the pending list after the setup. Add to `apps/api/test/ingest-auto-publish.int.test.ts` (D729): a token and its mail address made before the first method are held after the setup and see an editor's categories; one made in a passed session publishes; it is held after the last method is removed or a reset, also after a new setup; a share from a passed session publishes, also when retried; a stored share without the flag is held; `stepPassed` sent by a client is ignored
- [X] T034 [P] [US3] [unit] Add to `apps/api/src/ingest/auto-publish.test.ts` and `apps/api/src/services/account.service.test.ts`: `held_second_step` only when the stored role could publish; closing with a shared deck needs a step within the window, closing without one does not
- [X] T035 [P] [US3] [unit] `apps/web/src/deck-header/SecondStepNote.test.tsx`: shown on `heldRole` only, link to the main address on a deck domain, axe; the new reason in the tests of `apps/web/src/review/held-line.ts` and `apps/web/src/shares/share-state.ts`
- [X] T054 [P] [US3] [int] `apps/api/test/second-step-sensitive.int.test.ts` (D734), with `second_step_at` moved back: every row of contracts/api.md "Sensitive changes" answers `not_fresh` after the window (the default, four hours), writes nothing and works again after a pass; the same rows pass just before it ends; `name`, `language`, a category name, a new category without `visibility` and publishing are not asked, a new category with it is, except of a platform administrator in a communal deck; a mixed body is refused as a whole; a personal deck is unaffected; someone without the permission gets the ordinary 403, also a co-owner with an old pass who tries to hand over a deck of another account, and a stranger the 404; `not_set_up` for an owner without a step who hands over; a bearer session and a remembered session keep the old time; every row records `auth.second_step_gate`; and a list check that fails when a route in `apps/api/src/access/route-scope.ts` that writes under `/decks/:id` itself, `owner`, `members`, `invites`, `invite-links` or `categories` is not in the table. Unit `apps/api/src/access/recent-step.test.ts`: the limit itself with the default and with another window, deck kinds, administrator or not
- [X] T036 [US3] [e2e:smoke] `e2e/tests/smoke/second-step.spec.ts` with a code helper in `e2e/lib/`: an owner sees the notice, sets up the app, gets the deck tools, signs out, signs in with a code and lands on the card. The other specs' people pass the step through `e2e/fixtures/identity.ts`

### Implementation

- [X] T037 [US3] Split `resolveRole` and `heldRole` in `apps/api/src/access/authorize.ts` and convert every caller (D721): `access/visibility.ts`, `access/inviter.ts`, `ingest/sharer-role.ts`, `repositories/decks.repo.ts`, `repositories/invite-links.repo.ts`, `repositories/account-export.repo.ts`, `services/decks.service.ts`, `saved.service.ts`, `pending.service.ts`, `pending.coming-up.ts`, `ingest.service.ts`, `public-pages.service.ts`, `auth.service.ts`; `deckMembers` in `repositories/reminders.repo.ts` returns the role in force (has a method, or a personal deck) and `heldRole` when lowered, and the owner fallback in `packages/shared/src/reminders/dismissers.ts` uses both, with everyone left out by the lowered role recorded as `ineligible` in `services/notify.service.ts` and `services/notify.event-plan.ts`, and a planned reminder checked again in `reminderOutgoing`, `services/notify.outgoing.ts` (D721); existing tests of private reminders and event notices give their owner a method; `ingest/sharer-role.ts` returns both roles, and `jobs/ingest.ts` reads categories with the role in force (D729); add `heldRole` to `packages/shared/src/schemas/deck.ts`; run `pnpm api:openapi`
- [X] T038 [US3] Require the step in `apps/api/src/access/platform-admin.ts` and, for an account that owns a deck that is not personal, in `apps/api/src/services/account.service.ts` (D730)
- [X] T055 [US3] Create `apps/api/src/access/recent-step.ts` (D734), which gets the window from `SENSITIVE_SECOND_CHECK_WINDOW` in `env` and holds no number of its own, and call it after `authorize` (in `changeOwner` after the check of the account) for every row of contracts/api.md "Sensitive changes" in `apps/api/src/services/decks.service.ts` (`update`, `remove`, `changeOwner`), `memberships.service.ts` (`changeRole`, `remove`, `cancelInvite`, `invite`), `invite-links.service.ts` (`create`, `revoke`) and `categories.service.ts` (`create`, `update`), and in place of the plain check of T038 for writes in `apps/api/src/access/platform-admin.ts` and for closing an account in `account.service.ts`
- [X] T039 [US3] Add `held_second_step` to `packages/shared/src/ingest/constants.ts`, `apps/api/src/ingest/auto-publish.ts`, `apps/api/src/jobs/ingest.ts` and `apps/api/src/services/ingest-wiring.ts` (D729; data-model.md `ingest_jobs.auto_publish`). Carry the pass of the sender: `apps/api/src/services/ingest-tokens.service.ts` copies the session's time to the new token and `apps/api/src/repositories/ingest-tokens.repo.ts` fills `stepPassed` from it and from having a method (data-model.md `ingest_tokens.second_step_at`); `stepPassed` in `ingestRawSchema` (`packages/shared/src/schemas/ingest.ts`), written by `submit` in `apps/api/src/services/ingest.service.ts` (data-model.md `ingest_jobs.raw`) and read by `apps/api/src/ingest/sharer-role.ts`
- [X] T040 [US3] Create `apps/web/src/deck-header/SecondStepNote.tsx`, English and Hebrew, and place it beside `OwnDeckNote`; the message for `not_set_up` and the deck refetch in `apps/web/src/api/query-client.ts`; the hold texts in `apps/web/src/review/held-line.ts` and `apps/web/src/shares/share-state.ts` as in contracts/ui.md, both causes named; administration and closing an account lead to the setup. Screenshots of the deck in both languages compared with `OwnDeckNote`

**Checkpoint**: smoke passes. US1–US3 can ship.

---

## Phase 6: User Story 4 — Get back in after losing a device (P2)

**Goal**: an administrator can reset a person. (Recovery codes work since US2.)

**Independent Test**: reset another person; they sign in without a second step and got a mail.

- [X] T041 [P] [US4] [int] `apps/api/test/admin-second-step.int.test.ts`: reset deletes methods and codes, ends all sessions, forgets remembered devices, voids unused hand-off links, deletes push subscriptions, mails the person (share tokens named); a share after it is held; nothing to reset; the ten-minute rule; 404 for others; every outcome of `auth.second_step_reset`
- [X] T042 [P] [US4] [unit] `apps/web/src/admin/SecondStepResetScreen.test.tsx`: confirm sheet names the address and the reminder, both answers, axe
- [X] T043 [US4] Add `reset` to `apps/api/src/services/second-step.service.ts` and create `apps/api/src/routes/admin-second-step.ts` (D730; data-model.md `SecondStepReset.email`); sessions end through `revokeAllForUser`, which also forgets the devices; data-model.md `ingest_tokens.second_step_at` is cleared; classify it; run `pnpm api:openapi`
- [X] T044 [US4] Create `apps/web/src/routes/admin.second-step.tsx` and `apps/web/src/admin/SecondStepResetScreen.tsx`, the link beside the other administration links in `apps/web/src/settings/SettingsScreen.tsx`, the path in the two catalogues. Screenshots compared with `WaitingDecksScreen`
- [X] T045 [US4] Add the rules `SecondStepUnreadable` and `SecondStepReset` to `infra/monitoring/alerts.yml` and its tests; the runbook "Second step (072)" in `infra/README.md`: each alert, checking who asks, the SQL for the last administrator (FR-025), a changed key

---

## Phase 7: User Story 5 — Use it on a deck's own domain (P3)

**Goal**: codes work on the deck's address; passkeys lead to the main one.

**Independent Test**: sign in on a deck domain with a code, then with passkeys only.

- [X] T046 [P] [US5] [int] Add to `apps/api/test/second-step-sign-in.int.test.ts`: a hand-off from a confirmed session is confirmed, from any other is not; a hand-off made before the step was turned on, removed or reset gives nothing; code accepted and passkey routes refused on a deck domain; a device remembered there is not remembered on the main address, nor the other way round; a hand-off after a renewed pass on the main address brings the new time
- [X] T047 [P] [US5] [e2e:full] `e2e/tests/full/second-step-domain.spec.ts` (sibling `custom-domain-handoff.spec.ts`): code on the domain; passkeys only through the main address and back to the same card; the notice leads to the main address. The way back with a renewed time is covered in T046, because the browser tests cannot wait for the window
- [X] T048 [US5] Carry the timestamp through `createHandoff`, which now gets the session from `apps/api/src/routes/decks.ts` and issues under the address lock, and `consume` in `apps/api/src/services/auth.service.ts` and `apps/api/src/repositories/magic-links.repo.ts` (D728; data-model.md `magic_links.second_step_at`)
- [X] T049 [US5] Add the deck-domain view to `apps/web/src/account/SecondStepScreen.tsx`: no passkey button there but the way to the main address (`getDeckHost` and `mainUrl` in `apps/web/src/app/host.ts`), covered in `SecondStepScreen.test.tsx`; `followHandoff` (`apps/web/src/app/handoff.ts`) for the way back, also when the main address was already in a passed session. Screenshots compared with `ContinueOnMain`

---

## Phase 8: Polish

- [X] T050 [P] Docs: "Second step (072, ADR-104)" and Deviations in `docs/design/auth.md`; ADR-104 in `docs/adr.md` and its row in `docs/architecture.md`; `docs/design/privacy.md`, `docs/design/metrics.md`, `docs/design/ingestion.md` (`held_second_step`, share tokens), `docs/design/reminders.md` and `docs/design/events.md` (who is notified); a "Second step" line in `CLAUDE.md`; `README.md` (tokens for the import tool come from a confirmed session); the Phase 18 line in `PLAN.md`; spec 072 in `specs/README.md`
- [X] T051 Run `pnpm typecheck`, `lint`, `format`, `test:unit`, `test:int`, `test:e2e`, `build:web`, `budget`; record decisions and deviations in `specs/072-second-factor/implementation-notes.md`
- [ ] T052 (maintainer, manual: skip in `/speckit-implement`) Run `quickstart.md` by hand with a real phone and a real passkey

---

## Dependencies & Execution Order

- T001 blocks everything. Phase 1 → Phase 2 → US1 → US2 → US3 → US4, US5 → Polish.
- In Phase 2: T004 before T009 and T010; T005 before T006 (the default of the window); T006 and T007 before T008; T010 before T011.
- US2 needs US1 (a method to ask for). US3 needs US1 for the way back to the tools. US4 and US5 need US2 and can run side by side, except `second-step.service.ts` (US4) and `auth.service.ts` (US5) are each touched by one of them only.
- Shared files, in this order: `second-step.service.ts` T017, T028, T029, T043; `session-auth.ts` T010, T029; `routes/second-step.ts` T018, T028; `query-client.ts` T031, T040; `auth.service.ts` T010, T030, T037, T048; `account.service.ts` T010, T038, T055; `platform-admin.ts` T038, T055; `decks.service.ts` T037, T055; `SecondStepScreen.tsx` T031, T049; `second-step.int.test.ts` T013, T025; `second-step-sign-in.int.test.ts` T024, T046; `ingest.service.ts`, `ingest-tokens.repo.ts` and `sharer-role.ts` T037, T039.
- Within a story: tests, shared schema, service, route, web.

### Parallel examples

- Phase 2: T005 and T007, then T006 beside the rest. US1: T012–T015, then T020 beside T017. US2: T023–T027 and T053 (numbered last because it was added later; it belongs to US2's tests). US3: T032–T035 and T054 (T054 and T055 are numbered last because they were added later; T055 comes after T037 and T038). US4 beside US5: T041, T042, T046, T047.

## Implementation Strategy

First release is US1 + US2 + US3 in one PR. US4 follows in the same PR if possible: without it, a person who lost everything needs the written procedure (T045). US5 is last; until then a deck domain accepts codes, and a move between addresses asks again.

## Phase 9: Convergence

- [X] T056 Name the second-step data (sealed app key, passkeys, recovery codes, remembered devices) and the 14-day device cookie in the privacy notice `apps/api/src/public/privacy.ts` and move its `UPDATED` date (`docs/design/privacy.md` "Privacy notice": a new kind of personal data updates the notice in the same PR) per FR-028, FR-033 (missing)
