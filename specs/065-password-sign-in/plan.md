# Implementation Plan: Password sign-in

**Branch**: `065-password-sign-in` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md) | **Roadmap**: `community-go-list.md` stage 4, L4 part 2

**Input**: Feature specification from `/specs/065-password-sign-in/spec.md`

## Summary

A person asks for a mailed link, opens it, and chooses a password; that one flow joins a new person, gives a member a first password and resets a forgotten one. After that, address or username plus password signs them in. The link is today's sign-in link with a flag, consumed by today's `consume`, so gate, invitations and registration need no second implementation. New are one table, two API routes, one page, one form mode, one Settings section and one hashing library.

## Starting point

`main` @ `d40ff16`, latest migration `0041_custom_deck_domains`, deployed. Builds on 055 (one registration), 057 (link invites), 058 (Google sign-in, ADR-091), 060 (account closing), 062 (deck domains, scoped sessions). 064 is an open spec PR and does not overlap. Relevant code: `services/auth.service.ts` (`requestMagicLink`, `consume`, `openSessionWith`), `routes/auth-reopen.ts` with `web/src/account/ReopenScreen.tsx` (a mailed page that posts on a button), `profile.service`, `lib/rate-window.ts`.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: existing stack + `@node-rs/argon2` in `apps/api` (new, D649)

**Storage**: PostgreSQL 17: new `password_credentials`, new column `magic_links.sets_password` ([data-model.md](data-model.md))

**Testing**: Vitest unit and integration (Testcontainers), Playwright

**E2E tier**: smoke — joining and signing in with a password are critical journeys, and only the production image proves the native hashing binary loads (deployment boundary). Full — reset ending another session, username sign-in, uniform refusals, link invite with a password.

**UI reference**: password form → `ui/SignInForm.tsx` (same `.field`, button and message placement); "Use a password" → the "Continue with Google" button beside it; `/set-password` → `account/ReopenScreen.tsx` (`.page.page--narrow`, "gone" view) with `SignInForm` fields; username step → the username field of the profile screen; Settings "Password" → `DataSection` in `settings/SettingsScreen.tsx` (`.settings-notice` + `.settings-actions`).

**Past bugs**: `racy-button-assertion` (tests asserted a button before it rendered) → every new component test awaits each element with `findByRole`. Nothing else in the log touches sign-in, forms or settings.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome and iOS Safari

**Project Type**: pnpm monorepo — API + worker, PWA, shared packages

**Performance Goals**: one password check well under a second on the production host; hashing off the event loop

**Constraints**: web initial bundle ≤ 150 KB gzip (`/set-password` is its own route chunk; `@gobbit/shared/password` is a few constants and one function, zod-free); same origin; public repo

**Scale/Scope**: hundreds of members; at most 30 checks an hour per network address

## Constitution Check

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | `routes/auth-password.ts` parses; `services/password.service.ts` holds sign-in rules, `auth.service` keeps `consume`; SQL only in `password-credentials.repo.ts` and `magic-links.repo.ts` |
| II. One source of truth for contracts | bodies in `@gobbit/shared` `schemas/auth.ts`; `pnpm api:openapi` |
| III. Invariants live in the database | primary key = one per person; CHECK that only an Argon2id string is stored; CHECK on the link flag; down file |
| IV. Private by default | uniform refusals (D651); nothing derived from the password leaves the API; both routes `main-only`; no outbound call |
| V. Tests at the right tier | traceability table; smoke + full as above |
| VI. Lean, offline-first web | no new web dependency; new route chunk; the password lives in component state only, never in the query cache (mutations are not persisted; a test checks it) |
| VII. Simple, optional, deployable | no env var, no flag; one dependency, reason in D649; the previous image still runs after the migration |
| VIII. Accountable by default | Accountability table; one exception (constant limit) under Complexity Tracking |
| IX. Reuse before writing | reused: link request, limits, gate, consume, registration, session opening, uniform "gone", profile route, cookie helper, `safeNext`, sign-in form. New code only for hashing, the credential and the two screens |
| X. One UI system | UI reference above; tokens and `ui/` primitives only; screenshots per UI task |

Re-checked after design: no violation beyond the one tracked exception.

## Decisions this plan pins down

| ID | Decision | ADR? |
|----|----------|------|
| D646 | One mailed flow; a password is written only together with its link | ADR-098 |
| D647 | `magic_links.sets_password` flag, not a new purpose | ADR-098 |
| D648 | App page `/set-password`, address and token in the fragment, address re-checked by the API | ADR-098 |
| D649 | Argon2id through `@node-rs/argon2`, constants in one module | ADR-098 |
| D650 | Length 12–128 after NFC is the only rule | ADR-098 |
| D651 | Exactly one verification and one refusal for every failed sign-in | ADR-098 |
| D652 | IP limit first, then 10 tries an hour per identifier; password tries only | ADR-098 |
| D653 | Setting a password ends sessions, hand-off links and other password links; sign-in re-checks under lock | ADR-098 |
| D654 | Always on, main address only, no configuration | ADR-098 |
| D655 | Username offered afterwards through the profile route | no |
| D656 | Password form one press behind the mail form; Settings mails a link | no |
| D657 | `auth.password_set`, `auth.password_sign_in`, `intent` on `auth.magic_link` | no |
| D658 | Export describes the credential, never includes it | no |

## Project Structure

### Documentation (this feature)

```text
specs/065-password-sign-in/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md, tasks.md
├── contracts/password-sign-in.md
├── checklists/          # requirements.md, security.md
├── review-log.md        # review stages of the unattended run
├── READY.md
└── implementation-notes.md  # during /speckit-implement
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/password-credentials.ts        # new
├── src/schema/magic-links.ts                 # sets_password + CHECK
└── migrations/<next>_password_sign_in.sql, down/
packages/shared/src/
├── password.ts                               # new: PASSWORD_*, passwordLength(); subpath export
├── limits.ts                                 # RATE_PASSWORD_PER_IDENTIFIER
├── schemas/auth.ts                           # setPassword, two request bodies, set response
└── account-export (existing schema)          # password entry
apps/api/src/
├── auth/password-hash.ts                     # new: hash, verify, dummy verify; only importer of the library
├── repositories/password-credentials.repo.ts # new: findByUserId, findForUpdate, upsert
├── repositories/magic-links.repo.ts          # create with flag; expireUnusedForPasswordSet(email, now)
├── repositories/sessions.repo.ts             # revokeAllForUser returns the count
├── repositories/account-export.repo.ts       # passwordCredential(userId)
├── services/auth.service.ts                  # requestMagicLink flag; consume with password; flag check in callback
├── services/password.service.ts              # new: signIn
├── services/auth.events.ts                   # two events, closed sets
├── services/export.service.ts
├── routes/auth.ts                            # setPassword passes through
├── routes/auth-password.ts                   # new: two routes
├── access/route-scope.ts, middleware/session-auth.ts, lib/rate-window.ts, privacy/personal-data.ts
└── mail/copy.ts, mail/templates.ts           # setPassword copy (en, he) in the sign-in mail's layout
apps/api/test/password-*.int.test.ts          # new
apps/web/src/
├── ui/SignInForm.tsx, ui/PasswordSignInForm.tsx (new), ui/sign-in-copy.ts
├── account/SetPasswordScreen.tsx, account/UsernameStep.tsx   # new
├── routes/set-password.tsx (new), routes/sign-in.tsx
├── invites/JoinScreen.tsx
├── settings/PasswordSection.tsx (new), settings/SettingsScreen.tsx
└── api/session.ts, i18n/reader-frame.ts, analytics/catalogue.ts  # know the new path
e2e/
├── lib/mailbox.ts                            # wait for a set-password link
├── tests/smoke/password-sign-in.spec.ts      # new
└── tests/full/password-sign-in.spec.ts       # new
```

**Structure Decision**: `password.service.ts` is separate because `auth.service.ts` is already over a thousand lines and signing in shares nothing with links; setting a password stays in `auth.service.consume`, because it is a link being consumed.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001 same limits, gate, answer; default request unchanged | `requestMagicLink` | `auth.service.test.ts`, unit; `password-set.int.test.ts` |
| FR-002, FR-008 credential, revocation and new session are one change | transaction in `consume` | `password-set.int.test.ts` (failure injected after the upsert leaves the old password, sessions and link) |
| FR-003 opening uses nothing up | page posts on the button only | `SetPasswordScreen.test.tsx`, unit |
| FR-004 address match; fragment link | `consume`; mail template | `password-set.int.test.ts`; `templates.test.ts` |
| FR-005 length, NFC, untouched; link survives | shared schema; `password-hash.ts` | `password.test.ts`, `password-hash.test.ts`, unit; `password-set.int.test.ts` |
| FR-006 registration as a sign-in link does | `consume` branches | `password-set.int.test.ts` (open, waitlist, waiting deck invite, link invite) |
| FR-007 username step, skippable | `UsernameStep` | `UsernameStep.test.tsx` |
| FR-009 links not interchangeable, not used up | callback and set route; CHECK | `password-set.int.test.ts` |
| FR-010 Settings starts the flow for the own address | `PasswordSection` | `PasswordSection.test.tsx` |
| FR-011 address or username, any case | `password.service` | `password-sign-in.int.test.ts`; e2e full |
| FR-012, SC-003 one answer, one verification | `password.service` | `password.service.test.ts` (verify called once in every case); `password-sign-in.int.test.ts` (bodies and headers equal) |
| FR-013, FR-014, SC-004 limits before hashing; mail link unaffected | `password.service` | `password.service.test.ts` (verify not called); `password-sign-in.int.test.ts` |
| FR-015 landing and invite return; no earlier member's data | `safeNext`; `JoinScreen`; cache cleared on success (D656) | `PasswordSignInForm.test.tsx`, `SetPasswordScreen.test.tsx`, `JoinScreen.test.tsx` |
| FR-016, SC-006 only Argon2id at rest; nothing in logs or problems | CHECK; schemas | `password-credentials.int.test.ts`; `password-sign-in.int.test.ts` (captured logs and bodies) |
| FR-017 JSON only, main address only | required JSON body; `route-scope.ts` | `password-sign-in.int.test.ts` (form post, deck host) |
| FR-018 erased, exported as a description | FK; export service | `personal-data` classification test; `account-export.int.test.ts` |
| FR-019 mail form first and unchanged; hidden on deck hosts | `SignInForm` | existing `SignInForm.test.tsx` unchanged + new cases |
| FR-020 password managers | `autocomplete` attributes | `PasswordSignInForm.test.tsx`, `SetPasswordScreen.test.tsx` |
| FR-021 Hebrew | typed copy record | typecheck; `sign-in-copy.test.ts` |
| FR-022 always on, no configuration | no env var, no flag (D654) | e2e smoke on the default stack |
| D653 old session, hand-off link (also one in use), other password link (also at the same moment) | `consume` | `password-set.int.test.ts` (each one) |
| D653 racing sign-in | `password.service` | `password-sign-in.int.test.ts` (`changed`) |
| SC-001, SC-002 journeys, one mail | whole flow | e2e smoke |
| SC-005 other device signed out | revocation | e2e full |
| SC-007 existing sign-in unchanged | flag defaults to false | existing suites, untouched |
| SC-008 every refusal visible | `auth.events.ts` | the Accountability tests; runbook queries |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| Password link asked for | `auth.magic_link` (existing) + `intent: 'password'` | existing outcomes; new `refused · wrong_host` | existing | existing | aggregate by intent | existing | `auth.service.test.ts` |
| Password set, or refused | `auth.password_set` | `set`; `failed` · `invalid`, `wrong_kind`, `address_mismatch`, `used`, `expired`, `closed`, `invite_gone`, `onboarding`, `per_ip` | requestId, ipHash, userId, created, replaced, sessionsRevoked | info; warn on `failed` | aggregate by reason; instance for `address_mismatch` | `failed` > 20/h; any `address_mismatch` | `password-set.int.test.ts` |
| Password sign-in | `auth.password_sign_in` | `signed_in`; `refused` · `unknown`, `no_password`, `wrong_password`, `closed`, `changed`, `per_identifier`, `per_ip` | requestId, ipHash, identifierHash, by (`email`, `username`), userId when matched | info; warn on `refused` | aggregate by reason; refused ÷ all per hour | `refused` > 100/h; `per_identifier` > 10/h | `password.service.test.ts`, `password-sign-in.int.test.ts` |
| Registration, invite and waitlist outcomes on the way | existing events | unchanged | unchanged | existing | existing | existing | existing |
| Username chosen or refused | existing `profile.username` events | unchanged | unchanged | existing | existing | existing | existing |

A malformed body or a password of the wrong length is ordinary input validation, answered as everywhere else and not a decision event. Metrics follow from `decisionLogger.record` without new code.

**Operator controls**: `CALLBACK_PER_IP_PER_HOUR`, `MAGIC_LINK_PER_IP_PER_HOUR`, `MAGIC_LINK_TTL_MINUTES` (all existing). Runbook: a "Password sign-in (065)" table in `infra/README.md` beside the Google one.

## Rollout

- **Migration**: one additive migration (a table, a column with a default); reversible by its down file, which deletes stored passwords, so people fall back to the mail link.
- **Env / config**: none.
- **API client**: `pnpm api:openapi` (one field, two routes, one export entry).
- **Deploy order**: an ordinary deploy. An older API instance running during the roll-over ignores the flag and would treat a password link as a sign-in link for its 15 minutes: harmless, same mailbox.
- **After deploy**: one manual join and sign-in on production, then tell members it exists. The privacy notice does not exist yet (E7a); `docs/design/privacy.md` and the E7a line in `community-go-list.md` record that it must name the stored protected form of the password.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Guessing or leaked-password lists | M / H | per-identifier and per-IP limits before hashing; 12-character minimum; uniform refusals; alert on refusals |
| Hashing exhausts memory or CPU | L / M | 19 MiB each, bounded by the libuv pool (4 at a time) and by limits that run first |
| A second person on a shared device sees the previous member's cached decks | M / M | cache cleared after both password forms succeed (D656), tested in each |
| Native binary missing in the image | L / H | prebuilt for the image's platform; smoke runs on the production image |
| A stolen session sets a password | L / H | impossible by D646; needs the mailbox |
| Something issued before a reset outlives it | M / H | D653, one integration case per kind |
| `/set-password` treated as a member page (bounce, wrong language, tracked address) | M / M | the three path lists are one task with a test each; the page is not tracked (`null` in the catalogue, like `/account/reopen`) |
| Members keep using the mail link and see a busier page | M / L | one extra button; mail form unchanged |

## Needs approval

Nothing: no environment variable. The new dependency (D649) is the one the go list asks for ("Argon2id, new dependency"); reviewers should confirm the choice of package.

## Settle before starting

- [ ] The maintainer agrees that the mail link stays for everyone and stays first (spec, Clarifications).
- [ ] Next free migration number and that ADR-098 and D646–D658 are still free.

## Pruned after review

| Removed | Why |
|---------|-----|
| Changing the password by typing the current one | the mailed link does it; a second path needs its own limits and events |
| Removing a password; showing whether one exists | not asked for; would add state to `/me` |
| "Your password was changed" mail | a password only changes through a mail sent minutes earlier |
| Strength meter, composition rules, breached-password lookup | a dependency or an outbound call; length and limits cover it |
| Two-step verification, passkeys | separate features |
| Re-hashing on sign-in | there is one parameter set |
| An endpoint that turns the token into an address | the fragment carries it and the API checks it |
| A new mail kind, a new link purpose, a feature flag, an env var for the limit | existing ones serve |
| `?with=password` deep link | nothing links to it |

## Complexity Tracking

| Violation | Why needed | Simpler alternative rejected because |
|-----------|------------|--------------------------------------|
| VIII: `RATE_PASSWORD_PER_IDENTIFIER` is a constant, not tunable | it protects members, has no reason to differ per environment, and a new variable needs approval (VII) | an env var adds configuration nobody has asked to tune; precedent: `RATE_MAGIC_LINK_PER_EMAIL`, survey limits (056) |
