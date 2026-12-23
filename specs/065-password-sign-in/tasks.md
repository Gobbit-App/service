# Tasks: Password sign-in

**Input**: Design documents from `/specs/065-password-sign-in/`

**Prerequisites**: plan.md, spec.md, research.md (D646–D658), data-model.md, contracts/password-sign-in.md

**Tests**: required (constitution V). Within a phase, tests are written first and fail first.

**Organization**: by user story, each a shippable step. PR 1 = Phases 1–2, PR 2 = US1 + US2 (neither is useful alone), PR 3 = US3 + polish.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: different files, no dependency on an unfinished task
- Tiers: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]`
- UI tasks name their sibling and end with screenshots
- Component tests await each element with `findByRole` before acting on it (bug log: `racy-button-assertion`)

---

## Phase 1: Setup

- [X] T001 Check that ADR-098, D646–D658 and the next migration number are free on `origin/main`; add `@node-rs/argon2` to `apps/api/package.json` with `pnpm --filter @gobbit/api add` and confirm that hashing works inside the image built from `apps/api/Dockerfile` (D649)

## Phase 2: Foundational (blocks every story)

- [X] T002 [P] [unit] `packages/shared/src/password.test.ts`: `passwordLength` counts code points after NFC (accents typed two ways, emoji), spaces count, bounds at 11/12/128/129
- [X] T003 [P] [unit] `apps/api/src/auth/password-hash.test.ts`: round trip; two hashes of one password differ; NFC variants match; surrounding spaces matter; the result is an Argon2id string with the parameters of D649; `verifyDummy` resolves to false and hashes nothing on its first call
- [X] T004 [P] [int] `apps/api/test/password-credentials.int.test.ts`: a value that is not an Argon2id string is refused by the database; a second row for a user is refused; deleting the user removes the row; `sets_password` is refused on `invite` and `handoff` rows and on a row with a domain; the down file reverses the migration
- [X] T005 Create `packages/shared/src/password.ts` (data-model.md `Input limits.PASSWORD_MIN`, data-model.md `Input limits.PASSWORD_MAX`, data-model.md `Input limits.PASSWORD_RAW_MAX`, and `passwordLength`) with a subpath export in `packages/shared/package.json`, and data-model.md `Input limits.RATE_PASSWORD_PER_IDENTIFIER` in `packages/shared/src/limits.ts`
- [X] T006 Create `packages/db/src/schema/password-credentials.ts` (data-model.md `password_credentials.user_id`, data-model.md `password_credentials.password_hash`, data-model.md `password_credentials.created_at`, data-model.md `password_credentials.updated_at`), add data-model.md `magic_links.sets_password` to `packages/db/src/schema/magic-links.ts`, generate the migration and write its down file in `packages/db/migrations/down/`
- [X] T007 Create `apps/api/src/auth/password-hash.ts`: `hashPassword`, `verifyPassword`, `verifyDummy` (against one hash made when the module loads, with the same parameters; D651); the only importer of the library
- [X] T008 Create `apps/api/src/repositories/password-credentials.repo.ts` (`findByUserId`, `findForUpdate`, `upsert`) and classify the table in `apps/api/src/privacy/personal-data.ts` (D658), so the classification test passes
- [X] T009 Add the two events, their closed outcome and reason sets, their levels, and `intent` on `auth.magic_link` to `apps/api/src/services/auth.events.ts` (plan § Accountability), and the three rate keys to `apps/api/src/lib/rate-window.ts` (D652)

**Checkpoint**: migration applies and reverses; nothing visible changes.

---

## Phase 3: User Story 1 — Sign in with a password (P1)

**Goal**: address or username plus password opens a session.

**Independent Test**: with a credential inserted by the test, sign in by address and username; every kind of failure gives one answer.

### Tests first

- [X] T010 [P] [US1] [unit] `apps/api/src/services/password.service.test.ts`: `verify` or `verifyDummy` runs exactly once for success, unknown, no password, wrong password and closed; neither runs when a limit refuses; IP limit is checked first and then leaves the identifier's count alone; the same identifier in other letter case or with spaces shares one count; each outcome and reason is recorded with hashes only
- [X] T011 [P] [US1] [int] `apps/api/test/password-sign-in.int.test.ts`: success by address and by username in capitals; the old username stops working after a rename; the `401` bodies and headers of the four failures are equal; the eleventh try is `429` with `Retry-After` for a known and an unknown address, also with the right password, while `POST /auth/magic-link` still answers `200`; a form-encoded post is refused; a deck host answers as `main-only` routes do; a stale session cookie is ignored; a credential replaced between verification and session opening is refused as `changed`; captured logs and all answers contain neither password nor identifier
- [X] T012 [P] [US1] [unit] Tests in `apps/web/src/ui/PasswordSignInForm.test.tsx`, `apps/web/src/ui/SignInForm.test.tsx` (new cases only, existing ones untouched) and `apps/web/src/invites/JoinScreen.test.tsx`: mail form shows first; "Use a password" absent on a deck host; `autocomplete` is `username` and `current-password`; refused, paused and offline messages; success goes to `safeNext(next)`, on an invite back to the same invite; success first clears the cached queries and the last deck of an earlier member; the password is in no persisted query cache

### Implementation

- [X] T013 [US1] Add the sign-in request body to `packages/shared/src/schemas/auth.ts` (contract § `POST /auth/password/sign-in`)
- [X] T014 [US1] Create `apps/api/src/services/password.service.ts` `signIn` in the contract's order, with the session opened in a transaction that locks the credential and re-checks hash and account (D651–D653); wire it in `apps/api/src/services/index.ts`
- [X] T015 [US1] Create `apps/api/src/routes/auth-password.ts` with `POST /auth/password/sign-in` (sibling: `routes/auth-reopen.ts`), register it, classify it `main-only` in `apps/api/src/access/route-scope.ts`, add it to `LENIENT_PATHS` in `apps/api/src/middleware/session-auth.ts`, run `pnpm api:openapi`
- [X] T016 [US1] Create `apps/web/src/ui/PasswordSignInForm.tsx`, add the "Use a password" button to `apps/web/src/ui/SignInForm.tsx`, copy in both languages to `apps/web/src/ui/sign-in-copy.ts`, and use it in `apps/web/src/routes/sign-in.tsx` and `apps/web/src/invites/JoinScreen.tsx` (D656, including the clearing on success; sibling: `SignInForm`). Screenshots: phone 412 px + desktop 1280 px, light + dark, English and Hebrew, compared with `SignInForm`

**Checkpoint**: a seeded credential signs in; mail link and Google tests pass unchanged.

---

## Phase 4: User Story 2 — Join with a password (P1)

**Goal**: the mailed link that sets a password, for a new person.

**Independent Test**: unknown address, open registration: mail, password, username skipped, sign out, sign in with the password.

### Tests first

- [X] T017 [P] [US2] [unit] `apps/api/src/services/auth.service.test.ts`: `setPassword` creates a flagged row, mails the set-password link, records `intent`; shares the counters of sign-in links; unknown address in waitlist mode joins the waitlist; closed account is dropped with the usual answer; on a deck host refused as `wrong_host`; without the field, row, mail and event are as before. `apps/api/src/mail/templates.test.ts`: address and token only in the fragment, URL-encoded, both languages
- [X] T018 [P] [US2] [int] `apps/api/test/password-set.int.test.ts`: registers in open mode, through a waiting deck invite and through a link invite, with the same rows and events as a sign-in link; no account before submission; wrong length answers `400` and the link still works; address mismatch, unflagged link, used, expired, closed account, invitation gone all give one `410` body and the right reason; a flagged link at `GET /auth/callback` is refused and still works afterwards; two submissions of one link at once give one winner; two different password links of one address submitted at once give one `200` and one `410`, never a `500`; a failure after the credential write leaves link, old password and sessions as they were; per-IP limit runs before hashing; captured logs hold no password or token
- [X] T019 [P] [US2] [unit] `apps/web/src/account/SetPasswordScreen.test.tsx` and `UsernameStep.test.tsx`: address read-only with `autocomplete="username"`, field `new-password`; nothing is sent before the button; length message before sending; `410` and a missing or malformed fragment show the "no longer works" view; the username step shows only for a new person, can be skipped, shows "unavailable", then goes to `next`; success clears the cached queries and the last deck of an earlier member
- [X] T020 [P] [US2] [e2e:smoke] `e2e/tests/smoke/password-sign-in.spec.ts` with a set-password wait in `e2e/lib/mailbox.ts`: join by password, skip the username, sign out, sign in with the password

### Implementation

- [X] T021 [US2] Add `setPassword`, the set-password body and its answer to `packages/shared/src/schemas/auth.ts` (contract)
- [X] T022 [US2] Extend `requestMagicLink` in `apps/api/src/services/auth.service.ts`, `create` in `apps/api/src/repositories/magic-links.repo.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/mail/copy.ts` and `apps/api/src/mail/templates.ts` (D646–D648, D654)
- [X] T023 [US2] Extend `consume` in `apps/api/src/services/auth.service.ts` with the password step: flag and address checks, then `lockAddress`, before consuming; after it, in this order and in the one transaction: credential write, `expireUnusedForPasswordSet` (new in `apps/api/src/repositories/magic-links.repo.ts`, sibling `expireUnusedForDomain`), `revokeAllForUser`, new session (D646, D653). Make `revokeAllForUser` in `apps/api/src/repositories/sessions.repo.ts` return the number of sessions ended, as `revokeForDomain` does, for `auth.password_set`. Refuse flagged links in the callback
- [X] T024 [US2] Add `POST /auth/password` to `apps/api/src/routes/auth-password.ts`, classify it `main-only`, add it to `LENIENT_PATHS`, run `pnpm api:openapi`
- [X] T025 [US2] Create `apps/web/src/routes/set-password.tsx`, `apps/web/src/account/SetPasswordScreen.tsx` and `apps/web/src/account/UsernameStep.tsx` (D648, D655, D656 for the clearing on success; siblings: `ReopenScreen`, the profile username field). Screenshots of both steps and the "no longer works" view: phone 412 px + desktop 1280 px, light + dark, compared with `ReopenScreen`
- [X] T026 [US2] Make the new path known, each with a case in its existing test: `apps/web/src/api/session.ts`, `apps/web/src/i18n/reader-frame.ts`, `apps/web/src/analytics/catalogue.ts` (`null`, not tracked, like `/account/reopen`)
- [X] T027 [US2] Add "Set or reset password" to `apps/web/src/ui/PasswordSignInForm.tsx`: the mail form in password mode with its own sent message, on the sign-in page and in an invite (keeps `invite`). Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `SignInForm`

**Checkpoint**: smoke passes against the production image.

---

## Phase 5: User Story 3 — Set or reset a password as a member (P2)

**Goal**: members start the same flow; everything issued before stops working.

**Independent Test**: two devices, new password from one, the other is out.

### Tests first

- [X] T028 [P] [US3] [int] Add to `apps/api/test/password-set.int.test.ts`: replacing ends every cookie, bearer and deck-domain session and the old password; an unused hand-off link and a second password link stop working, an ordinary sign-in link and an `ing_` token do not; a hand-off link being used while the password is replaced leaves no working deck-domain session; `sessionsRevoked` is the real count; a session alone cannot set a password
- [X] T029 [P] [US3] [int] Add to `apps/api/test/account-export.int.test.ts`: `password` is null without one, holds the two dates with one, and the file never contains the hash
- [X] T030 [P] [US3] [unit] `apps/web/src/settings/PasswordSection.test.tsx`: sends the member's own address with `setPassword` and `next=/settings`; sent, paused and offline messages; absent on a deck host; does not say whether a password exists
- [X] T031 [P] [US3] [e2e:full] `e2e/tests/full/password-sign-in.spec.ts`: reset from Settings signs a second browser out and the old password is refused; username sign-in; one message for wrong password and unknown address; a link invite accepted by a new person with a password

### Implementation

- [X] T032 [US3] Create `apps/web/src/settings/PasswordSection.tsx` and place it in `apps/web/src/settings/SettingsScreen.tsx` (D656; sibling: `DataSection`). Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `DataSection`
- [X] T033 [US3] Add `password` to the shared account-export schema, `apps/api/src/repositories/account-export.repo.ts` and `apps/api/src/services/export.service.ts` (D658; sibling: `googleIdentity`); run `pnpm api:openapi`

**Checkpoint**: all three stories work; full tier passes.

---

## Phase 6: Polish

- [X] T034 [P] Docs: "Password sign-in (065, ADR-098)" in `docs/design/auth.md`; ADR-098 in `docs/adr.md` and its row in `docs/architecture.md`; the inventory in `docs/design/privacy.md`; the runbook table with queries and thresholds in `infra/README.md`; a "Password sign-in" line in `CLAUDE.md`; in `docs/design/privacy.md` also that the future privacy notice (E7a) names the stored protected form of the password; `README.md` if it lists sign-in methods
- [X] T035 Run `pnpm typecheck`, `lint`, `test:unit`, `test:int`, `test:e2e`, `budget`; record deviations in `specs/065-password-sign-in/implementation-notes.md` and `community-go-list.md`
- [ ] T036 (maintainer, manual: skip in `/speckit-implement`) Run `quickstart.md` by hand with a password manager on a phone

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → stories. T006 before T004 can pass, T005 before T007, T006 before T008.
- US1 and US2 can be built side by side after Phase 2, except where they share files: T021 follows T013 (`schemas/auth.ts`), T024 follows T015 (`auth-password.ts`, `route-scope.ts`, `session-auth.ts`) and T027 follows T016 (`PasswordSignInForm.tsx`). They ship together.
- US3 needs US2.
- Within a story: tests, shared schema, service, route, web.

### Parallel examples

- Phase 2: T002, T003, T004. US1: T010, T011, T012. US2: T017, T018, T019, T020. US3: T028–T031 (T028 after T018, same file).

## Implementation Strategy

MVP is US1 + US2: people can join and sign in with a password. US3 adds the Settings entry, the export line and the proofs for replacing; the reset itself already works from the sign-in page after US2, and T023 already ends what came before.
