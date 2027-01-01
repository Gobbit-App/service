# Authentication, personal deck, authorization, visibility, rate limits

_Overview: [architecture.md](../architecture.md). Decisions: [adr.md](../adr.md)._

## Authentication

### Magic links (D22–D26)

1. `POST /auth/magic-link { email }` always answers `200 { ok: true }` (no account enumeration; a malformed email is `400`). Rate limits run first (see below). The link token is `base64url(randomBytes(32))`; only `sha256(token)` is stored in `magic_links.token_hash`.
2. The mail (`Mailer`: `ResendMailer` / `ConsoleMailer` / `MemoryMailer`, chosen by `MAIL_PROVIDER`) carries `${API_URL}/auth/callback?token=…`. Sign-in links live `MAGIC_LINK_TTL_MINUTES` (15), invite links `INVITE_TTL_DAYS` (7).
3. `GET /auth/callback?token=` consumes the link with one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING *` (zero rows → invalid/used/expired, reason derived afterwards). The user is found, or created through the registration gate below, in exactly one place, `users.service.register()` (D25, D224). For invites it sets `accepted_at`. In the same transaction, `usersService.ensurePersonalDeck()` makes sure the user has a personal deck (Phase 3B) before the cookie session opens; a failure there rolls the whole callback back and redirects to `/auth/error?reason=onboarding`. It answers `303` to `${APP_URL}${next}` (or `${API_URL}/me` without `APP_URL`); `next` must be a relative path (`^/[^/\\]`). A bad link → `303 ${APP_URL}/auth/error?reason=…` or `401 /problems/magic-link-invalid`.

### Registration gate (D222–D224, D241)

- **Mode**: `REGISTRATION_MODE` is `waitlist` (default, closed) or `open`. The process logs `registration.mode` at start-up, at `warn` when production runs `open`.
- **At request time**: after the rate limits, `POST /auth/magic-link` looks the address up (`usersService.findExisting`, never creates). With the gate closed an unknown address gets no link: it is passed to `waitlist.service.join` (`kind: other`, `source: sign_in`, limits skipped because the sign-in limits already ran) and receives the waitlist mail. The answer is the same `200 { ok: true }` either way (D22).
- **One creation point**: `usersService.register(email, reason, { requestId, actorId? })` is the only caller of `usersRepo.createWithAccount`. Reasons: `deck_invite` (invites, any mode), `waitlist_invite` (032, any mode) and `open_sign_in` (callback, only when `open`; otherwise `RegistrationClosed`). New rows record `registered_via` and `registered_by` (the inviter); rows that predate the gate have both null.
- **Closed callback**: a sign-in link for an address without a user (e.g. requested before the gate closed) fails with `MagicLinkFailure('closed')`; the transaction rolls back, so the link stays unused and no user, deck or session is left. The route answers `303 ${APP_URL}/auth/error?reason=closed` or `401 /problems/magic-link-invalid` ("Registration is closed").
- **Decision events**: `auth.magic_link` (`sent`/`waitlisted`/`refused` · `per_email`/`per_ip`), `auth.callback` (`signed_in`/`failed` · reason), `users.register` (`created`/`existing`/`refused` · `registration_closed`, with `via`, `actorId`), `registration.mode` (`configured`). Queries and thresholds: `infra/README.md` § Registration gate.

#### Deviations

- `register` takes a context object `{ requestId, actorId? }` instead of a bare `actorId` (decision events need the request id).
- `requestMagicLink` checks the limits with `rateLimits.check` instead of `enforce`, so a refusal is recorded before the 429.
- `registration.mode` is recorded in `server.ts` after the listener starts, correlated by a per-process `bootId` (the decision logger accepts `bootId` besides `requestId`/`jobId`), not in `app.ts`, which every test builds.
- The "Join the waitlist" links on `/sign-in` and `/auth/error?reason=closed` ship with 030 (they target `/welcome`).

### Invite links (D466–D477, ADR-085)

A deck owner makes a link (`POST /decks/{id}/invite-links { name, role }`, never `owner`), shares it, and the first signed-in person who joins gets the link's role. Routes and schemas: `specs/052-invite-by-link/contracts/invite-links.md`.

- **Storage** (D466, D467): `deck_invite_links`, state derived from `accepted_at`/`revoked_at`/`expires_at` (waiting, accepted, revoked, expired); `CHECK (role <> 'owner')`. The token is stored as is (not hashed) so "Share again" returns the same link; it signs no one in. `magic_links.invite_link_id` ties a sign-in mail to a link.
- **URLs** (D468, D469): shared `/s/invite?t=` (API-rendered Open Graph page, `no-store`, `noindex`, generic text unless waiting), SPA `/join?t=`, anonymous `GET /invites/preview?t=`, join `POST /invite-links/accept { token }`. The token is never in a path, so request logs and analytics never carry it. The preview is outside `/public/*` but treated alike: `anonLimit`, credentials ignored (`LENIENT_PATHS`).
- **Joining** (D471): one transaction locks the link row, re-checks it is waiting (D473), the caller has no role, then creates the membership (or accepts a pending one with the link's role) and marks the link accepted. An already-member refusal leaves the link waiting and carries `deck.slug`.
- **Sign-in flow** (D472): `POST /auth/magic-link` takes an optional `invite`. Existing account: plain sign-in with `next = /join?t=`, the person taps Join. Unknown address and waiting link: a mail carrying `invite_link_id` in any registration mode (bypasses the waitlist, `via = invite_link`); at the callback `users.register(email, 'deck_invite', { actorId: creator })` and the join happen in one transaction, `next` is the deck. Stopped link: waitlist mode fails with `invite_gone` (no user), open mode registers `open_sign_in` and lands on `/join`.
- **Stops working** (D473, D474): when the creator is no longer an owner, the deck is deleted or personal; checked on every read, nothing written. Expiry is recorded when met (`refused · expired`), no sweep; count expired-unused links with SQL (`quickstart.md`).
- **Owners** (D475, D476): `INVITE_LINKS_WAITING_MAX` (default 10) is checked under a deck row lock. List shows waiting, `invalid` (creator no longer owner, no url, revoke only) and links ended within `INVITE_TTL_DAYS`. Permission is `member.invite`. Sharing sends the content event `invite-shared` (consenting owners only).
- **Alert thresholds** (per hour, defaults): `invite_link.create` refused · limit > 20; `invite_link.open` refused · invalid > 100 (guessing, watch by `ipHash`); `invite_link.join` refused · used > 20; `auth.callback` refused · `invite_gone` > 20. `invite_link.revoke` and `auth.magic_link` `via = invite_link` are aggregated only. The sign-in callback records its `invite_link.join` (`via = sign_in`) after the callback transaction commits, so a rolled-back callback logs nothing.
- **Decision events**: `invite_link.create` (created; refused · limit, personal), `invite_link.open` (shown; refused · used, revoked, expired, invalid; `surface` page/preview), `invite_link.join` (accepted; refused · used, revoked, expired, invalid, already_member; `via` join/sign_in), `invite_link.revoke` (revoked; refused · not_waiting), `auth.magic_link` with `via = invite_link`, `auth.callback` refused · `invite_gone`. Ids and hashes only.

#### Waitlist rule (D477)

`users.register` creating a user for any reason except `waitlist_invite` (so `deck_invite` by mail, username or link, and `open_sign_in`) removes that address's live `pending`/`confirmed` waitlist entry in the same transaction: `status = 'removed'`, `removed_by = NULL`, a `waitlist_events` `removed` row with a null actor (admin removals always carry an id), and a `waitlist.registered` decision event (`entryId`, `userId`, `via`). Migration `0030` applies it once to existing data. `invited` entries are untouched.

#### Deviations

- `inviteLinks.accept` takes `user` as a value or a function `(link) => user`, so the sign-in callback can register inside the locked transaction (after the D473 checks).
- `problemSchema` and `HttpError` gained an optional `deck: { slug }` for the already-member problem.
- The `/join` analytics pattern lives in `apps/web/src/analytics/catalogue.ts` (the route catalogue), not `packages/shared/.../screens.ts` (API-rendered pages only).
- `invite-preview` is in the not-persisted query set (`api/persist.ts`): a stranger's deck name must not reach IndexedDB.
- The invite-link forms and rows reuse the invite/member-row classes, so there is no new CSS; Revoke asks first, like removing a member.
- The invite name field uses the literal 60 (`INVITE_LINK_NAME_MAX`) because `@gobbit/shared` has no limits subpath export.

### Address invites (055, ADR-088)

A mail invite to an address with no account writes a `deck_invites` row (no user). An invite to an existing account stays a pending membership with `memberships.expires_at`. Contract: `specs/055-one-registration-flow/contracts/deck-invites.md`.

- **TTLs** (D508): address invites live `INVITE_TTL_DAYS` (7), invites to accounts `MEMBER_INVITE_TTL_DAYS` (30); a converted invite keeps its expiry (D507). Expiry is derived and refused when met, no sweep (D516).
- **Doors and the address lock** (D505): every door that can register (invite callback, sign-in callback, link invite, waitlist) takes the per-address lock before any invite or entry row; `register()` takes it again, re-entrant. The invite callback locks, checks (cancelled, expired, deck deleted, inviter gone, D531), finds or registers the user (`deck_invite`), converts (D504) and accepts, in one transaction.
- **Conversion** (D504, D533): `register()` makes the address's open invites pending memberships and re-points their unused links to the membership; the callback reads `membership_id` before `deck_invite_id`.
- **Sign-in link** (D512): an unknown address with a waiting invite gets a sign-in link in any mode (`auth.magic_link` `via = deck_invite`); the callback registers it through the newest invite, accepts nothing and lands on the personal deck.
- **Inviter** (D531): refused `inviter_gone` once the inviter is deleted or no longer an owner.
- **Runbook** (D516), invites that expired unopened in the last 7 days:

```sql
select count(*) from deck_invites
where converted_at is null and cancelled_at is null
  and expires_at between now() - interval '7 days' and now();
```

Invites renewed after they expired leave this count; add the `deck_invite.send` events with `outcome = resent` and `wasExpired: true` from the logs.
- **Decision events**: `deck_invite.send`, `deck_invite.cancel`, `deck_invite.open`, `deck_invite.convert`; `auth.magic_link` with `via`. Alerts: `infra/README.md` § Registration.

#### Deviations

- Migrations are `0033_deck_invites` and `0034_link_invite_reason` (`0032_deck_language` already existed); PR 2's is `0035`.
- The invite callback redirects with `303`, not `302`.
- `consume()` takes the address lock before locking the link row (D505 order); the contract listed the link first.
- See `specs/055-one-registration-flow/implementation-notes.md` for the rest.

### Google sign-in (058, ADR-091)

"Continue with Google" is a second way to prove an address; mail stays for everyone. Contract: `specs/058-google-sign-in/contracts/google-sign-in.md`. It is on only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; `GET /config` answers `auth.google` and the web renders the button only then. It stores no email, name, photo or token from Google.

- **Flow** (D544): `GET /auth/google/start` writes a `google_sign_ins` row (hash of a random `state`, `nonce`, PKCE `code_verifier`, safe `next`, optional invite-link id, ten-minute expiry), sets the HttpOnly `SameSite=Lax` cookie `gobbit_google` holding the state, and redirects to Google (`response_type=code`, `scope=openid email`, `code_challenge_method=S256`, `prompt=select_account`, never `login_hint`). `GET /auth/google/callback` needs the cookie to match `state` (the browser that left is the one that returned), consumes the attempt with one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING *`, exchanges the code, checks the claims, and only then opens one short transaction that resolves the person, ensures the personal deck, links the identity and opens the session. Slow Google calls never hold the address lock (D505). The attempt is consumed before the exchange, so a failed trip needs a new one.
- **Tables** (migration `0038_google_sign_in`): `google_identities` (`user_id` unique, `subject` unique, `created_at`) says only "this Google account may sign in this person". `google_sign_ins` holds one attempt: `state_hash` (unique), `nonce`, `code_verifier`, `next`, `invite_link_id`, `expires_at`, `used_at`. Used and expired attempts older than a day are deleted by the next start. Never stored: the address, name, photo, access or refresh token, the raw state.
- **ID token** (D545, D546): no new dependency. The payload is decoded and `iss`, `aud`, `exp`, `nonce`, `sub`, `email` and `email_verified === true` are checked; the signature is not verified, because the token comes straight from the token endpoint over TLS (OIDC Core 3.1.3.7). The issuer is operator configuration (`GOOGLE_ISSUER_URL`); a feature that ever accepts a token from the browser must verify signatures. Discovery and the token call use plain `fetch` with a 10 s timeout, discovery cached 24 hours. Because that TLS is the only trust, `parseEnv` rejects a non-https `GOOGLE_ISSUER_URL` unless `COOKIE_SECURE=false` (the local and e2e stacks).
- **Identity matching** (D547): (1) a known `sub` whose user is not deleted signs in that user even if the address changed; when the address now belongs to another account the event carries `identity: 'mismatch'` and that account is not signed in; (2) otherwise a verified address that matches an account signs in that account and links the `sub`, only when the account has no identity yet, else `identity_conflict` (a recycled address never takes over a linked account); (3) otherwise the address is unknown. Deleted users' rows are ignored and replaced when the `sub` links again. Two racing first trips hit `google_identities_user_uq` and end as `identity_conflict`.
- **Registration** (D548): an unknown address goes through `signInUser`, the same door as the mail callback (newest waiting deck or waitlist invite, nothing accepted, otherwise `open_sign_in`, refused in waitlist mode), in the same transaction as the identity insert. `register()` takes `method: 'mail' | 'google'`, used only in the `users.register` event; no `google` value was added to `registration_reason`. A waiting link invite (id stored on the attempt) goes through `inviteLinkUser`: it locks the link, registers (door `link_invite`, actor the link's creator) and joins in one step, landing on the deck. A link that no longer waits falls through to the normal gate.
- **Waitlist fallback** (D549): on `RegistrationClosed` the callback calls `waitlist.join({ …, source: 'sign_in', proven: true, skipRateLimits: true })`. A new entry is created confirmed and a `pending` one is confirmed in place, with no mail, since Google proved the address; other states are left alone. The person lands on `/auth/error?reason=waitlisted`, a friendly message, no session.
- **Landing, limits, config** (D550–D552): `next` goes through `safeNextPath` and `callbackSuccessLocation`; `invite` becomes `next=/join?t=`. Start counts against `MAGIC_LINK_PER_IP_PER_HOUR`, return against `CALLBACK_PER_IP_PER_HOUR` (no new variable).
- **Failures** (D553): `/auth/error` reasons `google_cancelled`, `google_failed`, `google_unverified`, `google_off`, `waitlisted` (all English, deckless surface). `google_failed` covers stale, replayed, forged, other-browser, provider, rate-limit, onboarding and identity-conflict cases, since the remedy is the same; the events keep the exact reason. `error=access_denied` records `denied` and a callback without `code` records `cancelled`; both show `google_cancelled`.
- **Decision events**: `auth.google_start` (`started`; `refused` · `per_ip`, `off`), `auth.google_callback` (`signed_in`, `registered`, `waitlisted`; `failed` · `cancelled`, `denied`, `state_mismatch`, `replayed`, `provider_error`, `claims_invalid`, `unverified`, `onboarding`, `identity_conflict`, `per_ip`, `off`, `invalid_query`; `identity` `linked`/`matched`/`mismatch`), `users.register` with `method`, and the waitlist events with `proven`. Ids and hashes only. Queries and thresholds: `infra/README.md`.
- **E2E stand-in** (D554): `e2e/fake-google/server.mjs`, a small dependency-free service in `infra/docker-compose.e2e.yml`, serves discovery, an authorize form (email, Continue, Cancel, "email not verified") and a token endpoint that checks the client secret and PKCE verifier and returns an unsigned ID token. The overlay points `GOOGLE_*` at it. Only the third-party host is replaced; sessions, database and mailbox are real.
- **Decisions in brief**: D544 code flow with PKCE, state cookie and a single-use row; D545 claims checked, signature not; D546 plain `fetch`, cached discovery; D547 identity by `sub`, then verified address; D548 unknown addresses reuse the registration door; D549 waitlist entries confirmed without mail; D550 same landing rules as a sign-in link; D551 existing per-IP limits; D552 button from `/config`; D553 one failure screen; D554 e2e stand-in; D555 no unlink, no profile data, mail stays.

#### Deviations from the plan

- A changed-address identity mismatch is recorded as the field `identity: 'mismatch'` on the info-level `auth.google_callback` `signed_in` event, not as a warn level, because decision-event levels key only on `event:outcome[:reason]`. Alerting greps the field.
- `invalid_query` is a callback whose query failed validation (an oversized `code` or `state`); it never reaches `finishGoogle`, so only `ipHash` and `requestId` are recorded.
- `replayed` covers unknown, used and expired attempts, because `consumeAttempt` returns null for all three and telling them apart would cost a lookup for no visible difference.
- `createAttempt` and `consumeAttempt` use a real `new Date()`, since the `used_at >= created_at` CHECK compares with the database's `created_at`.
- The callback reasons `per_ip` and `off` were added so callback refusals have a decision event. Because `auth.google_callback` has no `refused` outcome, they are recorded as `failed`; only `auth.google_start` records `refused`.
- The link race (two callbacks linking one user to two subjects) is mapped to `identity_conflict`.
- The service worker navigation denylist moved from an inline array in `sw.ts` to an exported `NAVIGATION_DENYLIST` in `sw-routes.ts` so it can be tested.
- `packages/db/test/migrations.int.test.ts` hardcodes the rollback order, so each older chain gained a `0038_google_sign_in` step.
- The waitlisted screen reuses the single "Try again" action instead of adding a "Join the waitlist" action, as the contract allows only the existing one.
- `finishGoogle` passes `GOOGLE_ISSUER_URL` (trailing slash trimmed) to the claim check, because the stand-in issues tokens for its in-network URL; the smoke e2e found this.
- E2E runs must be sequential within one worktree: two `pnpm test:e2e` runs share `e2e/test-results` and clobber each other's traces, although the stacks use their own ports and project names.

### Password sign-in (065, ADR-098)

A member can also sign in with their address or username and a password; the mail link and Google stay for everyone. Contract: `specs/065-password-sign-in/contracts/password-sign-in.md`. Always on, no env var; the two new routes are `main-only` and there is no password form on a deck host (D654).

- **One mailed flow** (D646, D647): `POST /auth/magic-link { email, setPassword: true }` mails a `sign_in` link flagged `magic_links.sets_password` (same limits, counters and always-`200` answer; on a deck host `400`, recorded `refused · wrong_host`). Joining, a first password and a reset are this one flow, and no route writes a password on the strength of a session. `GET /auth/callback` refuses a flagged token and `POST /auth/password` an unflagged one, leaving it unused.
- **Set** (D648): the mail opens `${APP_URL}/set-password#t=…&email=…`; address and token travel in the fragment, so they reach no access log, and opening consumes nothing. `POST /auth/password { token, email, password }` checks the per-IP limit, hashes, then in one transaction runs the same `consume` path as the callback (registration gate, waiting invites, link invites, personal deck) and writes the credential. Answers `200 { next, created }` with a session cookie; every refused link is the same `410`. A new person is then offered a username through `PATCH /me/profile` (D655).
- **Sign in** (D651, D652): `POST /auth/password/sign-in { identifier, password }` answers `204` with a session cookie. An identifier containing `@` is an address, else a username. After the limits exactly one Argon2 verification runs (a dummy hash when there is nothing to check), and unknown, no password, wrong password and closed account all answer the same `401 /problems/sign-in-refused`.
- **Storage and rules** (D649, D650): `password_credentials` (`user_id` primary key, `password_hash`; migration `0043_password_sign_in`). Argon2id via `@node-rs/argon2` (19 MiB, 2 iterations, parallelism 1) in `auth/password-hash.ts`, the only importer. The only rule is 12–128 code points after NFC (`@gobbit/shared/password`); never trimmed.
- **What a reset ends** (D653): under the per-address lock, the credential is written, unused hand-off links and other password links of the address expire, then every session of the person is revoked, remembered devices are forgotten and one new session opens. Sign-in re-checks the hash and the open account inside the transaction that opens its session. Ordinary sign-in links and `ing_` tokens are left alone.
- **Web** (D656): the mail form stays first; on the main host "Use a password" swaps in the password form, and Profile → Password mails a link to the member's own address without saying whether a password exists. Both password forms clear cached data before moving on.
- **Privacy** (D658): the export says `password: { setAt, changedAt }` or null, never the hash; see [privacy](privacy.md).
- **Decision events** (D657): `auth.password_set` (`set` with `created`, `replaced`, `sessionsRevoked`; `failed` · `invalid`, `wrong_kind`, `address_mismatch`, `used`, `expired`, `closed`, `invite_gone`, `onboarding`, `per_ip`), `auth.password_sign_in` (`signed_in`; `refused` · `unknown`, `no_password`, `wrong_password`, `closed`, `changed`, `per_identifier`, `per_ip`; `by`, `identifierHash`), and `auth.magic_link` with `intent: 'password'`. Ids and keyed hashes only. Queries and thresholds: `infra/README.md`.
- **Decisions in brief**: D646 one mailed flow; D647 a flag, not a new purpose; D648 app page, fragment; D649 Argon2id; D650 length only; D651 one verification, one refusal; D652 IP limit then identifier limit, no account lock; D653 what a reset ends; D654 main host, no configuration; D655 username offered after; D656 password form one press away; D657 two events and one field; D658 described in the export, never included.

#### Deviations

- The migration is `0043_password_sign_in` (`data-model.md` says `0042`, taken by 064); its `updated_at` trigger is appended by hand.
- `users.repo` gains `findForSignIn` (sees closed accounts, so `closed` is recorded by username too) and `lockLive` (share lock on the user row while the session opens).
- A NUL in `identifier` is a `400` (was a `500`); a form-encoded post is refused with `415`.
- `routes/join.tsx` passes the clearing helper to `JoinScreen`; on an invite the form closes and the screen asks who is signed in again instead of navigating to the same address.
- The password mail is its own template, `setPasswordEmail` (it builds the fragment link), sharing the sign-in rules sentence; the mail kind stays `sign_in`. A deck-host `setPassword` request is refused before the rate limits, so it does not count against them.
- The flag and address checks run before the wrong-host check, so a hand-off or deck-host token posted to `POST /auth/password` is `wrong_kind`. A link classified `replaced` is recorded as `expired` by `auth.password_set`. `CallbackRepos` gains `credentials`.
- D653: retired links get `expires_at` = the epoch, not `now`, so a hand-off already waiting on the row fails too.
- FR-015: a successful password form also clears editor drafts and unsubscribes this device from push (browser only). The same member signing in again after an expired session loses unsaved drafts (the mail link keeps them) and must turn notifications back on.
- "Set or reset password" is a link under the password field (`SignInForm` passes `onSetPassword`); Google is the only secondary button and the form switch is a link, a deliberate exception to `ui-system.md` §2. `onSubmit` gets `(email, invite, true)` for a password link, and `routes/sign-in.tsx` and `JoinScreen` send `setPassword`.
- `/set-password` reads `window.location.hash` (the router's copy may be decoded, turning `+` into a space). The "no longer works" view links to sign-in and names the two buttons. The used fragment stays in the address bar; leaving replaces the history entry.
- The Password section is hidden until `/me` has answered. Its words are in `settings/password-copy.ts` (en, he), since it is a reader surface (D590); its sent text does not reuse the sign-in page's waitlist wording.
- In the export, `password` sits under `devices`, beside `googleSignIn`.

### Second step (072, ADR-104)

An authenticator app, passkeys and recovery codes, asked for after any way of signing in. Anyone may turn it on; it is required for the deck tools of a shared or communal deck, for platform administration and for a few actions below. Always on: no switch, no grace period (D732). Spec: [`specs/072-second-factor`](../../specs/072-second-factor/spec.md); routes and the closed list of sensitive changes: [`contracts/api.md`](../../specs/072-second-factor/contracts/api.md).

- **Session state** (D719): `sessions.second_step_at` is the only state. Set: passed. Null and the person has a method (a confirmed app or a passkey): pending. Null and no method: none.
- **Pending sessions** (D720): `middleware/second-step-gate.ts` refuses everything (`403 /problems/second-step-required`, `reason: pending`), unclassified routes included, except sign-out and the second-step routes. On `anon`, `auth` and `main-only` routes and `POST /auth/reopen` the session is ignored instead. `ing_` tokens have no session and pass the gate.
- **Role in force** (D718, D721): `resolveRole` lowers a maintainer or owner of a non-personal deck to `editor` while the session has not passed; the stored role never changes. `authorize()` answers `reason: not_set_up` when only that is missing, and the deck DTO carries `heldRole` only when lowered. `heldRole()` (the stored role) answers membership questions only; `held-role.test.ts` lists its callers. Notices use the role in force too ([reminders](reminders.md#who-can-dismiss-d293), [events](events.md#notifications-d360d362)).
- **Methods** (D722, D724, D725): one app (TOTP, SHA-1, 6 digits, 30 s, one step either side, each step used once), up to ten passkeys (main address only, relying party = the host of `APP_URL`), and ten one-time recovery codes made with the first method (stored as SHA-256). The app key is sealed with `SECOND_STEP_KEY` (AES-256-GCM, bound to the user id, D723).
- **Limits** (D726, constants): 10 app codes and 10 recovery codes per person per hour, counted before the code is looked at; the app pauses after 50 wrong codes in a row (mailed). Every unusable code gets the same refusal.
- **Changing methods** (D727): needs a pass from the last ten minutes once a method exists (`not_fresh`), under the address lock and the user row lock. Removing any method forgets remembered devices; removing the last one deletes the recovery codes, clears `second_step_at` on all sessions and share tokens and voids unused hand-off links. Each change mails the person.
- **Derived sessions and shares** (D728, D729): `POST /auth/token-exchange` and the deck-domain hand-off carry `second_step_at` over. A share token records whether the session that made it had passed ([ingestion](ingestion.md#auto-publish-022-d192d193)).
- **Remembered devices** (D733): "Remember this device for 14 days" (off by default) sets `gobbit_device` (`__Host-gobbit_device` on a deck domain); `remembered_devices` holds the token's hash per person and address. A pending cookie session with that cookie is passed by `session-auth`, with the time of the real pass, so changes that need a fresh one still ask. The 14 days are never extended. Forgotten by: removing a method, a reset by an administrator, ending all sessions (new password, sign out everywhere, closing the account), losing the deck domain, or "Forget remembered devices".
- **Sensitive changes** (D734): creating a communal deck, deleting or handing over a deck, members and invites, its address and public switches, category visibility, every non-`GET` administration call, and closing an account that owns a non-personal deck need a pass no older than `SENSITIVE_SECOND_CHECK_WINDOW` hours (default 4, 1–24). `access/recent-step.ts` is the one helper; personal decks are never asked.
- **Administrators and reset** (D730): `/admin/*` needs a passed step (`not_set_up`), checked after the allow-list. `POST /admin/second-step-reset { email }` needs a pass from the last ten minutes, removes every method, ends sessions, forgets devices, deletes push subscriptions, unpasses share tokens and mails the person. Runbook, the last administrator and a changed key: [`infra/README.md`](../../infra/README.md#second-step-072).
- **Web** (D731): `pending` and `not_fresh` redirect to `/second-step?next=`; a lowered person sees a notice on the deck; settings at `/settings/second-step` (QR drawn in the browser). On a deck domain, app and recovery codes work there, and passkeys go through the main address and hand back.
- **Decision events**: `auth.second_step` (`passed`, `refused` · reason, `unreadable`), `auth.second_step_change`, `auth.second_step_gate` (`required` · `pending`/`not_set_up`/`not_fresh`; `lowered` from `GET /decks/{id}`), `auth.second_step_reset`; `devicesForgotten` on `auth.password_set`, `account.delete` and `domain.sessions_ended`. Ids only. Alerts: `SecondStepUnreadable`, `SecondStepReset`.

#### Deviations

- The down file is `0048_second_step.down.sql`, the name `src/migrations.ts` loads. Problem types and reasons live in `schemas/second-step.ts`; there is no shared problem-type list.
- `CurrentUser extends UserIdentity`; users read without a session are `UserIdentity`, so no pass state is invented for them.
- `apps/web` has no axe, so the accessibility checks of the new screens are in the second-step Playwright specs.
- The export's `secondStep` field names (`authenticatorApp`, `passkeys`, `recoveryCodes`, `rememberedDevices`; dates only) are fixed by its int test, not the data model.
- Removing the last method records the removal (with `devicesForgotten`) and also `turned_off`, and sends one mail.
- Mails about the second step are English only, like other deckless mails.
- New recovery codes without a method record `refused · no_setup`; removing a missing method is 404 with no event; a confirmation refused as `not_fresh` still counts towards the hourly limit.
- Passkeys have no names; the list shows "Passkey 1, 2, …" by position. New recovery codes show in the "Recovery codes" section, which takes focus. Any method change also re-reads the decks.
- A replayed app code counts towards the hourly limit, not the 50-wrong pause. A pass whose session was ended meanwhile answers 401, rolls back and records `auth.second_step · refused · session_ended` (not in the plan's table).
- `GET /invites/preview` never reads credentials (D174), so it answers a pending person as a stranger.
- The `pending`/`not_fresh` redirect goes through the unsaved-changes guard. `/sign-in`, `/auth/error`, `/account/reopen` and `/set-password` do not redirect.
- Refusals decided after a weaker `authorize` (surveys, card and category actions) call it again with the stronger permission, so a lowered person gets `not_set_up`.
- Heirs, last-owner guards, member lists, invite-creator checks and `managesSharedDeck` stay on the stored role.
- A step refusal from administration or closing an account is recorded only as `auth.second_step_gate`, not also as `admin.denied` or `account.delete`. Closing checks the step after reading the owned decks and before the confirmed choices, so a changed plan is not revealed.
- A platform administrator who maintains a communal deck without a passed step gets `not_set_up` for a category change without `visibility`; one whose stored role is editor is not asked. `visibility` in the body asks everyone. The check runs right after the permission, so a missing member, invite, link or category answers the step refusal first.
- A pass exactly as old as the window still counts. `HEAD` on the administration counts as a write.
- `stepPassed` is stored on a share only when the session or token had passed and the person has a method; the worker checks the method again. Making a token locks the user row and re-checks the method.
- `GET /ingest/{id}` leaves `raw.stepPassed` out, so publishers do not learn about a sharer's second step (the shared schema still lists it as optional). A lowered sharer's poll becomes a text card.
- The second-step notice and the own-deck note never stack. On `not_set_up` only the deck list and deck details are read again. Administration and closing an account show the message with a "Set up" link, with no redirect.
- The way back to the deck after setup is kept in memory and dropped on reload; from a deck domain there is none. The `not_set_up` message is in `api/problem-copy.ts`.
- `SecondStepUnreadable` is `page`, `SecondStepReset` is `warn`. The last-administrator SQL records no event and sends no mail; the runbook asks the operator to note it and tell the person.
- Reset: a closed account answers as `no_account`; an administrator may reset their own account; an unfinished app setup is `no_method`; the ten-minute check comes before the address lookup. The screen says only that it was done, and the 404 does not say which part is missing. The link uses the `refresh` icon.
- Using a hand-off link also takes the address lock, so a removal or reset cannot pass between its use and the new session (D728 named issuing only).
- A hand-off made before the step was turned on still signs in, as a pending session; only removal and reset void the link.
- No hand-off link or bearer token is minted from a session that ended while the request ran (`session-invalid`).
- On a deck domain the way to the main address shows for anyone with a passkey, not only with passkeys alone (FR-026). The link is `/second-step?deck=<slug>&next=<deck path>`; after the pass the main address takes the fallback address from the person's own deck list, never from the link.
- `safeNext` accepts `/second-step?deck=…` as the one `/second-step` value of `next`, so signing in on the main address keeps the deck and card.

### Platform admins (D234)

- **Who**: `PLATFORM_ADMINS`, a comma-separated email list (trimmed, lower-cased, empty by default). No column, no UI to grant it; a compromised session can't widen it. `admin.config` records the count (never the emails) at start-up, at `warn` when production has none.
- **Guard**: `access/platform-admin.ts` — middleware on `/admin/*` runs after session auth (signed-out → 401) and before request validation; anyone else gets `404 /problems/not-found` (ADR-004) and an `admin.denied` event (`not_admin` with `actorId`, or `signed_out`; route label only). It returns a branded `PlatformAdmin` that admin services require. A listed admin also needs the [second step](#second-step-072-adr-104).
- **Web**: `GET /me` carries `isPlatformAdmin`; Settings shows a "Platform" section with the links, and `/admin/*` screens render not-found otherwise. First user: 032's waitlist admin (ADR-064).

### Sessions (D27–D31)

- `sessions` rows are opaque random tokens stored as hashes, `kind` `cookie | bearer`, sliding lifetime `SESSION_TTL_DAYS` (90): `last_seen_at`/`expires_at` are bumped in one `UPDATE` at most once an hour.
- Cookie `gobbit_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` per `COOKIE_SECURE`, `Domain` per `COOKIE_DOMAIN` (host-only when unset).
- **Precedence**: `Authorization: Bearer` first; the cookie only when no bearer header exists. A bad bearer is `401 /problems/session-invalid` even with a valid cookie.
- `POST /auth/token-exchange` (cookie-authenticated only) mints a separate `bearer` session (with the same `second_step_at`, D728) and returns `{ token, expiresAt }` once.
- `POST /auth/logout` revokes the current session (clears the cookie); `POST /auth/logout-all` revokes all of the user's sessions.
- Lookup is by hash, then `timingSafeEqual` on the stored hash. All expiry logic reads the injected clock `now()` (D42).
- **Retention**: the daily `prune-sign-ins` job (`SIGN_IN_PRUNE_CRON`, 04:15) deletes sessions `SESSION_RETENTION_DAYS` (1) after they expire or are revoked, and `magic_links` rows `MAGIC_LINK_RETENTION_DAYS` (3) after the later of `expires_at` and `created_at` (D653 sets some expiries to the epoch), and expired remembered devices. It records `auth.prune · pruned` with the counts. A link opened after that is `invalid` instead of `expired` or `used`.

### CORS and CSRF (D32)

`hono/cors` with `CORS_ORIGINS` and `credentials: true`. `middleware/csrf.ts` wraps `hono/csrf` over `CORS_ORIGINS` plus the API's own origin, for cookie-authenticated unsafe requests; requests with an `Authorization` header skip it. Rejections are `403` problem+json.

## Personal deck and first card (Phase 3B)

Supersedes D25's "no deck is auto-created": every account gets exactly one personal deck, ensured on every sign-in (new users, invitees, and accounts that predate this phase; no backfill migration).

- **Marker**: `decks.is_default` (TS `isDefault`) marks the personal deck. Its `kind` is `personal`, but other decks can also be `personal`, so code finds it only by the flag: `decks.repo#findDefaultForAccount(accountId)`.
- **DB invariants** (migration `0007_default_deck`, hand-written part appended to the generated SQL; down file `migrations/down/0007_default_deck.down.sql`): partial unique index `decks_default_per_account_uq` on `(owner_account_id) WHERE is_default AND deleted_at IS NULL`; CHECK `decks_default_is_personal` (`NOT is_default OR kind = 'personal'`); CHECK `decks_slug_not_reserved` (`slug <> 'me'`); trigger `decks_protect_default` (BEFORE DELETE OR UPDATE OF deleted_at, is_default) raising `default_deck_protected` (P0001) unless `pg_trigger_depth() > 1`, so an account delete can cascade.
- **Ensure**: `usersService.ensurePersonalDeck(user)` sits next to `register()`. It inserts with `ON CONFLICT DO NOTHING` and reads the row back (`ensureDefault`), so it is idempotent. `GET /auth/callback` runs consume link, find or create user, ensure deck, open session in one transaction (`buildCallbackRepos` in `services/index.ts`). An ensure failure is logged (`[auth] onboarding failed`) and surfaces as `MagicLinkFailure('onboarding')`.
- **Address**: the stored slug is `personal-<accountId>` and is never shown. `resolveDeck` maps `me` to the caller's default deck (404 when there is none), and `toDeckDto` returns `slug: 'me'` when `isDefault`. `me` is `RESERVED_DECK_SLUG` in `@gobbit/shared`, which no other deck can take. The default name is `PERSONAL_DECK_NAME` ("My deck") and can be renamed.
- **409 rules** (`/problems/personal-deck`): deleting the deck, patching `slug` or `isPublic` on it, and inviting a member to it. Renaming is allowed.
- **Landing (web)**: `pickLanding` in `lib/last-deck.ts` opens the last deck if it is still listed, else `me`, else the only deck, else the home list. The home empty state reads "No decks yet".
- **Card editor (web)**: `/d/$slug/new` (`routes/d.$slug.new.tsx`) renders `CardEditor` inside the deck layout. It creates text and link cards only, with the category defaulting to the deck's default one. `useCreateItem` posts to `POST /decks/{id}/items` and invalidates every item list. API field errors show in `role="alert"` (`problemMessages`). The "Add card" link (`AddCardLink`) appears only for roles with `item.create`.

## Authorization (D33–D35)

- `resolveRole(user, deck, membership)`: users of the deck's `owner_account_id` are implicitly `owner`; otherwise the **accepted** membership's role; pending or none → no role. It is the role in force: without a passed [second step](#second-step-072-adr-104), owner and maintainer of a non-personal deck become `editor` (D718).
- `can(role, permission)` (`@gobbit/shared` authz) is a pure table over the `Permission` union; the matrix is unit-tested exhaustively.
- `authorize()` combines both: no role → `404` (ADR-004); role lacking the permission → `403 /problems/forbidden` with `permission` and `role` extension members.
- `GET /decks` and `GET /me` return owned ∪ accepted-member decks, each with the caller's `role`.
- Memberships: `GET /decks/:id/members` (implicit owner first, pending included), `POST /decks/:id/invites { email, role }` (creates the user if needed, pending membership + invite link; `201`, resend `200`, accepted member `409`, self `400`), `DELETE /decks/:id/members/:userId`.
- Role change (D185): `PATCH /decks/:id/members/:userId { role }` needs `member.invite` + `member.remove` (owners and co-owners). `409` for the caller's own role (`/problems/own-role`), a user of the owner account (`/problems/implicit-owner`), a pending invite (`/problems/invite-pending`, re-invite instead) and for demoting the last `owner` membership of a deck whose account has no users (`/problems/last-owner`; `memberships.repo.updateRole` locks the deck's owner rows `FOR UPDATE` in the same transaction). The same role is a `200` no-op; the new role applies on the next request (roles are resolved per request).
- A resend to a pending member replaces the invite: the membership takes the new `role`, inviter and `invited_at`, and every unused invite link of that membership is expired (it reports `reason=expired`), so only the newest link works.
- `owner` memberships (co-admins) get every owner permission except `deck.delete`: `DELETE /decks/:id` additionally requires the caller to belong to the deck's owner account (`403 /problems/forbidden`, `permission: deck.delete`, `role: owner`). This is the one rule outside the `can()` matrix (D34 had deferred resource-level rules).

## Visibility (D38)

`visibleCategoriesWhere(role)` (`access/visibility.ts`) is the single predicate: owner/maintainer → all; editor/reader → `shared` + `public`; no role → `public` (Phase 8). It is applied in:

1. category listing,
2. item listing (`EXISTS` over `item_categories ⋈ categories`, so pagination stays consistent),
3. item get (no visible category → `404`),
4. the `?category=` slug filter (invisible → `404`),
5. `categoryIds` validation on create/patch (invisible → `400`),
6. the item DTO (`categoryIds` lists only visible categories).

## Rate limits (D39–D40)

Postgres table `rate_limit_counters`, fixed one-hour windows, `INSERT … ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count`. Keys and limits (from `@gobbit/shared`): `magic-link:email:<sha256>` 5, `magic-link:ip:<ip>` 20, `callback:ip:<ip>` 30; Phase 6 adds `media-sign:user:<id>` 60 and `link-preview:user:<id>` 30 (008). Password sign-in (065) adds `password-sign-in:ip:<ip>` and `password-set:ip:<ip>` (both `CALLBACK_PER_IP_PER_HOUR`, counted apart from the callback) and `password-sign-in:id:<keyed hash>` 10 (`RATE_PASSWORD_PER_IDENTIFIER`, known and unknown alike). The second step adds per-person keys for app and recovery codes (10 an hour each, `SECOND_STEP_TRIES_PER_HOUR`). The email counter is checked before any user lookup, so a `429 /problems/rate-limited` (with `Retry-After`) reveals nothing. Rows older than two windows are purged on ~1% of increments. The client IP is the socket address unless `CLIENT_IP_HEADER` names a trusted header; `X-Forwarded-For` is never trusted implicitly.

**Requests per person.** Limits for signed-in people; the write ones are env-tunable, the read one is a constant (`READ_PER_USER_PER_MINUTE`):

| What | Limit | Where |
|---|---|---|
| Creating a card (`POST /decks/{id}/items`) | 2 a minute and 50 an hour; admins 30 and 500 | `services/item-create-limit.ts`, right before the insert: the minute in memory, then `item-create:user:<id>` in Postgres |
| Every other write, and card creates that fail | 30 a minute | `middleware/user-request-limit.ts`, in memory, before the route |
| Reads (`GET`) | 600 a minute | the same middleware, counted apart from writes |

- *Admin* means a platform admin anywhere, or an owner or maintainer in a communal deck. Each person has one count across all decks; the deck being written to only picks the limit.
- Only a card that passes validation counts toward the create limits, so a mistake costs none of them. Every create first takes a slot of the 30 a minute and gives it back on `201`; a failed one (validation, no access, over a create limit) keeps it, so hammering the endpoint with bad cards is cut off before the route runs (only the session lookup still reaches the database). Someone who has used all 30 can't create a card until the minute ends either.
- Reads: opening a deck is 10 requests, and an open list refetches one page per 20 loaded cards every minute and after a write. The busiest scripted minute (searches and reloads without a pause) was 301. A refused background refresh keeps the cards already on screen.
- The 30 and the 600 skip `/auth/*` (sign-out always works) and the two lookups sent while typing (`/me/username/check`, `/members/lookup`), which have hourly limits of their own. Bulk import is one write; shares and import rows keep their daily caps.
- Each refusal records `rate_limit.refused` with reason `per_user`, the bucket (`item_create_minute`, `item_create_hour`, `user_write`, `user_read`) and the person's id, and counts toward the `RefusalsHigh` alert.
- Only a platform admin may create a communal deck (`decks.service.create`; anyone else gets 403 and a `deck.create` refusal is recorded), and a deck's kind never changes, so nobody can make themselves a communal admin. Owners may still invite co-owners and maintainers.
- The API scripts (`import:notes`, `search:load`) wait out a `429` that lifts within a minute.
