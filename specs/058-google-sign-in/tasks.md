# Tasks: Sign in with Google

**Input**: Design documents from `/specs/058-google-sign-in/`

**Prerequisites**: plan.md, spec.md, research.md (D544–D555), data-model.md, contracts/google-sign-in.md, quickstart.md. The three env vars (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ISSUER_URL`) are approved (plan, "Needs approval"); the implementation PR links that approval.

**Tests**: REQUIRED (constitution V). Every plan traceability row maps to a test task below. **E2E tier**: smoke for sign-in and registration through Google; full for the failure and invite cases (plan, Technical Context). The e2e stack runs `REGISTRATION_MODE=open`, so waitlist-only behaviour (US3) is proven at integration tier only.

**Organization**: grouped by user story; each story is independently testable.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Tier]** for test tasks: `[unit]`, `[int]` (Docker), `[e2e:smoke]`, `[e2e:full]`
- **UI tasks** (any `.tsx`/`.css`) name the sibling they copy and end with "screenshots: phone 412 px + desktop 1280 px, light + dark, compared with <sibling>"; without screenshots the task is blocked, not done

## Path conventions

API `apps/api/src/{routes,services,repositories,google}/`, integration tests `apps/api/test/`; web `apps/web/src/`; DTOs `packages/shared/src/schemas/`; schema `packages/db/src/schema/`, migrations `packages/db/migrations/` (+ `down/`); e2e `e2e/tests/{smoke,full}/`, stand-in `e2e/fake-google/`.

---

## Phase 1: Foundational (blocking prerequisites)

**Purpose**: schema, settings, the Google client and its pure helpers, records, and the e2e stand-in. Nothing here is user-visible.

- [X] T001 Add optional `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (both set or neither: a refinement, same style as the `RESEND_API_KEY` check) and `GOOGLE_ISSUER_URL` (`z.url().optional()`, default `https://accounts.google.com`, **no https check**: the e2e stack runs the production image over http) in apps/api/src/env.ts; Google is on only when both id and secret are set
- [X] T002 [P] [unit] Env validation cases (neither set, both set, only one set fails, issuer default and http accepted) in apps/api/src/env.test.ts
- [X] T003 [P] Drizzle tables `google_identities` and `google_sign_ins` in packages/db/src/schema/google-sign-in.ts, exported from packages/db/src/schema/index.ts. `google_identities`: `id` uuid pk default random; `user_id` uuid not null FK `users(id)` ON DELETE CASCADE, **unique** (`google_identities_user_uq`); `subject` text not null, **unique** (`google_identities_subject_uq`); `created_at` timestamptz(3) not null default now. `google_sign_ins`: `id` uuid pk; `state_hash` text not null, **unique** (`google_sign_ins_state_hash_uq`); `nonce` text not null; `code_verifier` text not null; `next` text; `invite_link_id` uuid FK `deck_invite_links(id)` ON DELETE SET NULL; `expires_at` timestamptz(3) not null; `used_at` timestamptz(3); `created_at` timestamptz(3) not null default now; index on `expires_at`; CHECK `used_at IS NULL OR used_at >= created_at`
- [X] T004 `pnpm db:generate` → packages/db/migrations/00NN_google_sign_in.sql (next free number after 057's; the plan wrote `0038`) + hand-written packages/db/migrations/down/00NN_google_sign_in.down.sql
- [X] T005 [P] [int] Migration round-trip and constraints (duplicate `subject`, duplicate `user_id`, duplicate `state_hash`, the `used_at` CHECK, cascade on hard delete; the two tables have exactly the columns in data-model.md, no email, name, token or secret column) in packages/db/test/google-sign-in.int.test.ts
- [X] T006 [P] Add `auth: { google: boolean }` to `appConfigSchema` in packages/shared/src/schemas/config.ts and the Google start/callback query schemas (`next`, `invite`; `code`, `state`, `error`) in packages/shared/src/schemas/auth.ts
- [X] T007 [P] [unit] Config schema accepts and requires `auth.google`; query schemas reject oversized values, in packages/shared/src/schemas/auth.test.ts
- [X] T008 [P] PKCE helpers (random state, nonce, verifier; S256 challenge) and ID-token claim checks in apps/api/src/google/claims.ts: decode the payload with `Buffer`/`JSON.parse` (no signature check, D545); require `iss` (`https://accounts.google.com`, `accounts.google.com` or the configured issuer), `aud` = client id, `exp` in the future, `nonce` equal, `sub` and `email` present, `email_verified === true` (a string `"true"` is rejected); return `{ sub, email }` or a typed reason (`claims_invalid`, `unverified`)
- [X] T009 [P] [unit] Claim checks and PKCE (valid token, wrong `iss`, wrong `aud`, expired, wrong `nonce`, missing `sub`, unverified, `email_verified` as a string, `alg: none` accepted, malformed token, S256 vector) in apps/api/src/google/claims.test.ts
- [X] T010 Google client interface and implementation in apps/api/src/google/client.ts: discovery fetched from `${GOOGLE_ISSUER_URL}/.well-known/openid-configuration` and cached in process for 24 hours (a failed fetch fails that start, no stale copy); `authorizeUrl({ state, nonce, challenge })` with `scope=openid email`, `prompt=select_account`, `redirect_uri=${API_URL}/auth/google/callback`, never `login_hint`; `exchangeCode({ code, verifier })` as one POST with `AbortSignal.timeout(10_000)`, no redirects followed, returns only the ID token string; plain `fetch` (D546)
- [X] T011 [P] [unit] Client with a fake `fetch` (discovery cached for a day and refetched after; discovery failure; token endpoint non-200; timeout; authorize URL parameters exact, no `login_hint`) in apps/api/src/google/client.test.ts
- [X] T012 Repository in apps/api/src/repositories/google-sign-in.repo.ts: `createAttempt` (hash of state, expiry **start + 10 minutes**, also `DELETE … WHERE expires_at < now() - interval '1 day'`), `consumeAttempt` (one atomic `UPDATE … WHERE state_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING *`), `findIdentityBySubject` (joins `users` with `deleted_at IS NULL`), `findIdentityByUser`, `linkIdentity` (`ON CONFLICT (subject) DO UPDATE SET user_id = …` only while the old owner is deleted; a concurrent identical pair is ignored)
- [X] T013 [P] [int] Repository: single use (second consume returns nothing), expiry, cleanup of old rows, subject lookup ignores soft-deleted users, link replaces a deleted owner's row, link of a second subject to a user with one is refused by the unique `user_id`, in apps/api/test/google-sign-in.repo.int.test.ts
- [X] T014 [P] Decision events `auth.google_start` (`started`; `refused` · `per_ip`, `off`) and `auth.google_callback` (`signed_in`, `registered`, `waitlisted`; `failed` · `cancelled`, `denied`, `state_mismatch`, `replayed`, `expired`, `provider_error`, `claims_invalid`, `unverified`, `closed`, `onboarding`, `identity_conflict`; fields requestId, ipHash, userId, created, via, identity `linked | matched | mismatch`) with levels (warn on `failed` and `mismatch`) in apps/api/src/services/auth.events.ts; add `method` (`mail` | `google`) to the `users.register` event type
- [X] T015 [P] Rate keys `googleStartIp` and `googleCallbackIp` in apps/api/src/lib/rate-window.ts; attempt-cookie helpers (`gobbit_google`, HttpOnly, `SameSite=Lax`, `Path=/`, `Max-Age=600`, `Secure` as `COOKIE_SECURE`, a clearing form) in apps/api/src/lib/cookies.ts
- [X] T016 [P] [unit] Cookie attributes and the rate keys' shape in apps/api/src/lib/cookies.test.ts and apps/api/src/lib/rate-window.test.ts
- [X] T017 [P] E2E stand-in service in e2e/fake-google/server.mjs (plain Node, no dependencies): `GET /.well-known/openid-configuration` (`authorization_endpoint` built from its `PUBLIC_URL` setting so the browser can reach it, container-internal `token_endpoint`); `GET /authorize` requires `client_id`, `redirect_uri`, `state`, `nonce`, `code_challenge` and renders a small form (email field, Continue, Cancel, "email not verified" checkbox); Continue redirects to `redirect_uri` with a single-use `code` and the `state` (the `sub` is a stable hash of the email); Cancel returns `error=access_denied`; `POST /token` checks `client_id`, `client_secret`, `redirect_uri` and the PKCE verifier against the stored challenge and returns an unsigned (`alg: none`) ID token
- [X] T018 [P] [unit] Stand-in behaviour (discovery, code single use, PKCE mismatch, cancel, unverified) in e2e/fake-google/server.test.ts
- [X] T019 Add a `fake-google` service and the `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ISSUER_URL` overlay to infra/docker-compose.e2e.yml (published on `127.0.0.1:${GOOGLE_PORT}`, with `PUBLIC_URL=http://127.0.0.1:${GOOGLE_PORT}` for the stand-in, and the API's `GOOGLE_ISSUER_URL` pointing at the in-network `http://fake-google:<internal port>`); generate a third port, `GOOGLE_PORT`, in `writeEnv` and `start()` of e2e/run.ts exactly like `WEB_PORT` and `MAILBOX_PORT` (same retry on a bind error; never a fixed port, so parallel runs do not clash); add the three variables to `x-api-env` in infra/docker-compose.yml (unset by default); keep e2e/lib/compose.test.ts and e2e/lib/no-env.test.ts green (e2e reads no env var)

**Checkpoint**: foundation ready; user stories can begin.

---

## Phase 2: User Story 1 - A member signs in with Google, with no mail (Priority: P1) 🎯 MVP

**Goal**: a person with an account signs in through Google (same verified address, or the identity they linked before) and gets the usual session; the button shows only when Google is configured.

**Independent Test**: with an existing account, sign in through the stand-in with the same address: signed in, no mail sent, one `google_identities` row; sign in again with Google and by mail link: same account.

### Tests for User Story 1

> Write these first; they must FAIL before implementation.

- [X] T020 [P] [US1] [int] Existing account by verified address (no mail, session cookie, identity linked, landing and consent as for a link), by known `sub` after an address change (`identity: mismatch` when the new address belongs to another account: signed in by `sub`, not that account), unverified refused, account with another identity refused as `identity_conflict`, mail link and Google reach one user, and after a sign-in nothing from the ID token (email, name, tokens) is stored beyond `sub` and the existing user row, nor appears in any captured log line (FR-012, FR-013), in apps/api/test/google-sign-in.existing.int.test.ts (uses a fake `GoogleClient` injected through `AppDeps.googleClient`, T026)
- [X] T021 [P] [US1] [unit] Order of work in `finishGoogle`: cookie check → consume attempt → exchange and claims with **no transaction open** → one transaction; events recorded with hashes only, in apps/api/src/services/auth.service.test.ts
- [X] T022 [P] [US1] [unit] `GET /config` returns `auth.google` true only when id and secret are set, in apps/api/src/routes/config.test.ts
- [X] T023 [P] [US1] [unit] `SignInForm` shows the Google link only when given an href, and the link is a plain anchor; copy exists for `en` and `he`, in apps/web/src/ui/SignInForm.test.tsx and apps/web/src/ui/sign-in-copy.test.ts
- [X] T024 [P] [US1] [e2e:smoke] A member signs in with Google through the stand-in with the address they registered by mail, lands in the app, no second mail arrives in the mailbox, and a second browser context signs in to the same account, in e2e/tests/smoke/google-sign-in.spec.ts

### Implementation for User Story 1

- [X] T025 [US1] `startGoogle` and the existing-account half of `finishGoogle` in apps/api/src/services/auth.service.ts, beside `consume()`: rate limit via `rateLimits.check` (start uses `MAGIC_LINK_PER_IP_PER_HOUR`, return uses `CALLBACK_PER_IP_PER_HOUR`, own keys), Google off refused, attempt created, state cookie value returned; on return compare cookie to `state`, consume the attempt, `exchangeCode`, claim checks, then one transaction: identity by `sub` (deleted users ignored) → user; else verified address → existing user, linked **only when that user has no identity** (else `identity_conflict`); `ensureOnboarding`; session via `openSessionWith`; events from T014. An unknown address throws a typed `unknown_address` (handled in US2)
- [X] T026 [US1] Wire a real `GoogleClient` (or none when off) into `Services` in apps/api/src/services/index.ts and the `AuthService` deps; add an optional `googleClient` to `AppDeps` in apps/api/src/app.ts (the test seam: integration tests pass a fake, the default is the real client when Google is configured)
- [X] T027 [US1] Routes `GET /auth/google/start` and `GET /auth/google/callback` (OpenAPI, tags `auth`, 302/303 only; attempt cookie set on start and cleared on every callback response; success redirect through `callbackSuccessLocation`; failure through `callbackFailureLocation`) in apps/api/src/routes/auth-google.ts, registered in apps/api/src/app.ts next to `registerAuthRoutes`
- [X] T028 [P] [US1] `auth.google` flag in `buildAppConfig` in apps/api/src/routes/config.ts (true only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; nothing else exposed)
- [X] T029 [US1] `pnpm api:openapi` (regenerate packages/api-client; commit the diff)
- [X] T030 [US1] "Continue with Google" in apps/web/src/ui/SignInForm.tsx (optional `googleHref` prop; `ButtonLink document variant="ghost"` row under the form) and copy for `en` and `he` in apps/web/src/ui/sign-in-copy.ts; no new colour, breakpoint or layout pattern, no Google logo glyph (ADR-059); reuse a spacing step from `.sign-in__join` if a class is needed (UI reference: `ButtonLink document` + `.sign-in__join`; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the existing "Join the waitlist" row on `/sign-in`)
- [X] T031 [US1] Pass `googleHref` (`/api/auth/google/start?next=…` or `?invite=…`) from `configQuery` in apps/web/src/routes/sign-in.tsx and apps/web/src/invites/JoinScreen.tsx (screenshots of both screens, same viewports, compared with their current look)
- [X] T032 [P] [US1] Confirm the service worker's navigation fallback never serves `/api/auth/google/*` (denylist covers `/api/`); add a case to apps/web/src/sw-routes.test.ts and fix apps/web/src/sw-routes.ts only if it fails

**Checkpoint**: an existing member signs in with Google; Google off shows nothing. MVP.

---

## Phase 3: User Story 2 - A new person registers with Google (Priority: P1)

**Goal**: an address with no account registers through the existing registration, whatever the door, with no mail.

**Independent Test**: registration open, fresh address through Google: one user, personal deck, door `open_sign_in`, no mail. With a deck invite waiting for the address: door is the invite, the invite is a pending membership, nothing accepted.

### Tests for User Story 2

- [X] T033 [P] [US2] [int] Registration open: fresh address → one user, one personal deck, `registered_via = open_sign_in`, identity linked, no mail, `users.register` event has `method: 'google'`; waiting deck invite → door `deck_invite`, membership pending (not accepted), lands on the personal deck; waiting waitlist invite → entry marked registered; two waiting invites → newest is the door and the other stays pending; concurrent double callback for one new address → one user; a soft-deleted user's identity row is replaced when the same Google account registers again as a new user (FR-003), in apps/api/test/google-sign-in.register.int.test.ts
- [X] T034 [P] [US2] [unit] `register` records `method` in the `users.register` event and defaults to `mail`, in apps/api/src/services/users.service.test.ts
- [X] T035 [P] [US2] [e2e:smoke] A new person registers through Google (open sign-up), answers the consent question, lands on the personal deck, no mail arrives, in e2e/tests/smoke/google-sign-in-register.spec.ts

### Implementation for User Story 2

- [X] T036 [US2] `register(email, reason, ctx)` takes an optional `method` (`mail` default, `google`) used only in the `users.register` and `waitlist.registered` events in apps/api/src/services/users.service.ts
- [X] T037 [US2] Unknown-address branch of `finishGoogle` in apps/api/src/services/auth.service.ts: inside the same transaction call `signInUser(r, email, requestId)` (waiting invite or waitlist invite is the door, nothing accepted, other invites become pending; `open_sign_in` when open), pass `method: 'google'`, insert the identity, then `ensureOnboarding` and the session (`register` already marks a waiting waitlist entry registered, FR-009)

**Checkpoint**: Stories 1 and 2 both work.

---

## Phase 4: User Story 3 - The waitlist still guards the door (Priority: P1)

**Goal**: with registration waitlist-only, Google never creates an account for an address with no account and no waiting invite.

**Independent Test**: waitlist mode, unknown address through Google: waitlist answer, no user, no session, one entry (however often repeated), no mail.

### Tests for User Story 3

- [X] T038 [P] [US3] [unit] `join({ proven: true })`: new entry created confirmed with no mail; existing `pending` entry confirmed in place with no mail (the `proven` branch runs before the resend-the-confirm-mail path); `confirmed`, `invited` and other states left as they are; repeat changes nothing; events carry `proven`, in apps/api/src/services/waitlist.service.test.ts
- [X] T039 [P] [US3] [int] Waitlist-only mode: unknown address through Google → redirect `reason=waitlisted`, no user, no session, mailbox stays empty, entry confirmed once; address with an account still signs in; address with a waiting invite still registers, in apps/api/test/google-sign-in.waitlist.int.test.ts

### Implementation for User Story 3

- [X] T040 [US3] `proven` option on `join` in apps/api/src/services/waitlist.service.ts and a confirm-in-place method on apps/api/src/repositories/waitlist.repo.ts (`pending` → `confirmed`, `waitlist_events` row in the same transaction); no confirm mail when `proven`
- [X] T041 [US3] On `RegistrationClosed` in `finishGoogle` (apps/api/src/services/auth.service.ts) call `waitlist.join({ email, kind: 'other', source: 'sign_in', proven: true, skipRateLimits: true, requestId })`, record `waitlisted`, answer `reason=waitlisted`; no account, session or identity

**Checkpoint**: the gate holds for Google.

---

## Phase 5: User Story 4 - Invites and Google meet cleanly (Priority: P2)

**Goal**: link invites work through Google (a stranger is registered and joined once, in one locked step); address invites are never accepted by a Google sign-in.

**Independent Test**: a waiting link invite and a stranger: registered and a member. A second stranger on the same single-use link: admitted by nobody. Invite `a@…` by mail, sign in with Google as `b@…`: `a`'s invite unchanged, no account for `a`.

### Tests for User Story 4

- [X] T042 [P] [US4] [int] Link invite: stranger through Google → registered (door `link_invite`, actor the link's creator) and a member in one step; second stranger on the same single-use link → not joined (waitlist mode: waitlist answer); used, revoked, or creator-no-longer-owner link → falls through to the normal gate; account holder → signed in and landed on `/join?t=` to tap Join; address invite for another address untouched, no user for the invited address, in apps/api/test/google-sign-in.invites.int.test.ts
- [X] T043 [P] [US4] [e2e:full] A stranger opens a link invite, continues with Google through the stand-in and is a member of the deck; the same link used again by a second stranger does not add a member, in e2e/tests/full/google-sign-in-link-invite.spec.ts
- [X] T044 [P] [US4] [e2e:full] A deck invite sent to one address and a Google sign-in with another address: the invite stays pending (still shown to its owner), the second address has an account and lands on its personal deck, in e2e/tests/full/google-sign-in-address-invite.spec.ts

### Implementation for User Story 4

- [X] T045 [US4] In `startGoogle` (apps/api/src/services/auth.service.ts) accept `invite`: `deps.invites.findWaiting(token)`; store the link id on the attempt and `next=/join?t=<token>` (`safeNextPath`, D550)
- [X] T046 [US4] In `finishGoogle`: unknown address with the stored link id → the existing `inviteLinkUser` (locks the link, registers only if it still waits, joins in the same transaction, D548(a)) fed a row-shaped value (address, link id, `next`); a link that no longer waits falls through to `signInUser`; an existing account lands on `next` (`/join?t=`) and joins by its own tap

**Checkpoint**: invites and Google compose; one link admits one person.

---

## Phase 6: User Story 5 - Google is optional, and failing cleanly (Priority: P2)

**Goal**: off means nothing shows and the routes refuse; every failed trip ends on the sign-in side with a plain message and creates nothing.

**Independent Test**: unset the settings: no button, `GET /auth/google/start` ends on `reason=google_off`. With Google on: cancel, replayed return, return from another browser, unverified address, provider error and rate limit each end on `/auth/error` and leave `users` and `google_identities` unchanged.

### Tests for User Story 5

- [X] T047 [P] [US5] [int] Each failure: `error=access_denied` and no code (`google_cancelled`), missing cookie, cookie that differs from `state`, unknown/expired/used attempt (`google_failed`), unverified (`google_unverified`), client throws (`google_failed`, `provider_error`), start and callback past the per-IP limit (`google_failed`, recorded `refused · per_ip`), Google off (`google_off`, `refused · off`); every case creates and changes nothing, clears the attempt cookie and records the exact reason, in apps/api/test/google-sign-in.failures.int.test.ts
- [X] T048 [P] [US5] [unit] Copy and parsing for the new reasons in apps/web/src/lib/auth-error-copy.test.ts and apps/web/src/routes/auth.error.test.tsx
- [X] T049 [P] [US5] [e2e:full] Cancel at the stand-in → `/auth/error` message with the mail option; replaying the returned URL → "didn't complete"; unverified address → "hasn't verified"; each leaves no user created, in e2e/tests/full/google-sign-in-failures.spec.ts

### Implementation for User Story 5

- [X] T050 [US5] Map every failure to its `/auth/error` reason in `finishGoogle` and the route (`google_cancelled`, `google_failed`, `google_unverified`, `google_off`, `waitlisted`; `closed` stays for the defensive case); without `APP_URL` answer `problem+json` like `/auth/callback`, in apps/api/src/services/auth.service.ts and apps/api/src/routes/auth-google.ts
- [X] T051 [US5] New reasons and one-line English messages in apps/web/src/lib/auth-error-copy.ts and apps/web/src/routes/auth.error.tsx (`google_cancelled`, `google_failed`, `google_unverified`, `google_off`, `waitlisted`; the existing "Back to sign in" action, deckless surface stays English; screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the existing `closed` reason on `/auth/error`)

**Checkpoint**: all five stories work; failures are quiet and recorded.

---

## Phase 7: Close-out

**Purpose**: keep the repository's docs and gates true.

- [X] T052 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int` (+ `pnpm budget`: the web bundle gains only an anchor and strings)
- [X] T053 e2e at the plan's tier: `@smoke` passes in CI's `e2e` job; `@full` specs pass with `pnpm test:e2e --grep @full`
- [X] T054 [P] docs/design/auth.md: "Google sign-in (058, ADR-091)" section (flow, tables, decisions D544–D555, "Deviations from the plan" from implementation-notes.md)
- [X] T055 [P] docs/adr.md: ADR-091 (code flow with PKCE, no ID-token signature check and its premise, identity matching) and the one-line row in docs/architecture.md (keep it under 250 lines)
- [X] T056 [P] README.md env table (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ISSUER_URL`) and CHANGELOG.md entry (optional vars, not a deploy blocker; **Action required** only for an operator who turns Google on: create the OAuth client and set the two secrets)
- [X] T057 [P] infra/README.md § Registration: "Google sign-in (058)" table with the `jq` queries and alert thresholds from the plan's Accountability table
- [X] T058 [P] specs/README.md: reserve D544–D555 and ADR-091 for `058-google-sign-in` (resolve the conflict with 057's line at merge)
- [X] T059 [P] CLAUDE.md ground rules: one line under Auth about Google sign-in (two API routes, `google_identities`, off unless both settings are set, mail unchanged)
- [X] T060 PLAN.md: link this spec under its phase; community-go-list.md Tracking (start, tick on merge, deviations)
- [ ] T061 (maintainer, manual: skip in `/speckit-implement`, tick by hand at launch) Before turning it on in production: E7a privacy notice names Google; create the OAuth client (consent screen External and published, scopes `openid email`, redirect URI `${API_URL}/auth/google/callback`, privacy-policy link); set the two variables in Dokploy; one real sign-in on the deployed host (plan, Rollout)
- [X] T062 Run quickstart.md scenarios 1–12 against the stand-in
- [X] T063 `/speckit-converge` until Converged, then `/ponytail:ponytail-review` before the PR

---

## Dependencies & Execution Order

- **Phase 1 (Foundational)** blocks everything. Inside it: T001 → T002; T003 → T004 → T005; T006 → T007; T008 → T009; T010 needs T008 and T011 follows it; T012 needs T003/T004; T014, T015, T016, T017, T018 are independent; T019 needs T017.
- **US1 (Phase 2)** needs Phase 1. T025 needs T008, T010, T012, T014, T015; T027 needs T025/T026; T029 needs T027 and T028; T030 → T031 needs T029; T024 needs T019 and the whole story.
- **US2 (Phase 3)** needs US1's `finishGoogle` (T025, T027). **US3 (Phase 4)** needs US2's unknown-address branch (T037). **US4 (Phase 5)** needs T025 and T037. **US5 (Phase 6)** can start after T027 (its reasons are consumed by US1's route) but is closed last.
- **Close-out** after all desired stories.

### Within each story

Tests written and FAILING before implementation; schema → repository → service → route → `api:openapi` → web.

### Parallel opportunities

- Phase 1: T002, T005, T007, T009, T011, T013, T014–T018 touch different files and run together once their prerequisites exist.
- US1: T020–T024 (tests) together; T028 and T032 are independent of the service work.
- US2–US5: every test task has its own file (`google-sign-in.<story>.int.test.ts`, one e2e spec per task), so the `[P]` test tasks of a story, and of different stories, run together.

## Implementation Strategy

1. **MVP**: Phase 1 + US1 (existing members sign in with Google). Ship dark (variables unset) and test on the stand-in.
2. Add US2 and US3 together before turning Google on anywhere: registering without the waitlist guard must never ship alone.
3. US4 and US5 next; US5's reasons are needed for any failure to read well, so do not turn Google on in production without them.
4. Close-out, then the manual production steps (T061).

## Notes

- Log decisions the plan did not make, and deviations, in `specs/058-google-sign-in/implementation-notes.md` as you go.
- Commit after each task or logical group (conventional commits, e.g. `feat(api): …`).
- One test file per task (the integration and e2e files are split by story on purpose), so `[P]` never means two workers editing one file. A new test task that must share a file is not `[P]`.

---

## Phase 8: Convergence

- [X] T064 [US3] In `finishGoogle` (apps/api/src/services/auth.service.ts) wrap the `waitlist.join({ proven: true })` fallback so any error (conflict after retries, DB error) is recorded as `auth.google_callback` `failed · provider_error` and answered as `google_failed`, never a raw 5xx; an `existing_user` race result must not send a mail; add an integration case (join throws → `/auth/error?reason=google_failed`, decision recorded) to apps/api/test/google-sign-in.failures.int.test.ts per FR-014, FR-007, Accountability (partial)
- [X] T065 [US5] Clear the attempt cookie and redirect to `/auth/error?reason=google_failed` also when the callback query fails validation (oversized `code` or `state`) in apps/api/src/routes/auth-google.ts, with a unit case in apps/api/src/routes/auth-google.test.ts per FR-014 (partial)
- [X] T066 [US5] Record `auth.google_start` `refused · provider_error` when discovery fails or the attempt cannot be created in `startGoogle` (apps/api/src/services/auth.service.ts; add the reason to `auth.events.ts` if missing) with a unit case in apps/api/src/services/auth.service.test.ts per SC-007 / Accountability (partial)
- [X] T067 Remove the unused callback reasons `expired` and `closed` from `GOOGLE_CALLBACK_REASONS` in apps/api/src/services/auth.events.ts (nothing emits them; unknown, used and expired attempts record as `replayed`, see implementation-notes.md) and keep typecheck green per plan: reason list (unrequested)
- [X] T068 [US1] Add a Google integration case "signing in with Google on a device that already has a session opens a new session for the Google account" to apps/api/test/google-sign-in.existing.int.test.ts per US1/AC3 (partial)
- [X] T069 [US5] Record a decision event when the callback query fails validation (the T065 redirect): `auth.google_callback` `failed · invalid_query` (add the reason to `auth.events.ts`, ipHash and requestId only, never the oversized values) from the per-route hook in apps/api/src/routes/auth-google.ts, with a unit case in apps/api/src/routes/auth-google.test.ts per Constitution VIII / FR-014 (partial)

---

## Phase 9: Review fixes

- [X] T070 Reject a non-https `GOOGLE_ISSUER_URL` in apps/api/src/env.ts when `COOKIE_SECURE` is true (the production default); keep http working where `COOKIE_SECURE` is false (the e2e stack); add cases to apps/api/src/env.test.ts and confirm the e2e smoke still passes (ponytail review 1: the ID token is trusted without a signature check only because the token endpoint is reached over TLS)
- [X] T071 [unit] `waitlist.join({ proven: true })` for an address that gets an account between the registration rollback and the join sends no mail and still answers `existing_user`, in apps/api/src/services/waitlist.service.test.ts (ponytail review 2)
- [X] T072 [unit] On a non-OK token response, `exchangeCode` in apps/api/src/google/client.ts includes Google's short `error` code (cap about 60 characters, `[a-z_]` only; never the whole body) in the thrown message so setup mistakes can be diagnosed from the log; case in apps/api/src/google/client.test.ts (ponytail review 3)
