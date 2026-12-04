# Research: Sign in with Google

Decisions continue the project-wide `D` series (this feature reserves D544–D555 and ADR-091). Nothing here needed outside research beyond reading the repository; the open points were choices, not unknowns.

## D544 — Authorization-code flow, PKCE, state, nonce, one row per trip

**Decision**: `GET /auth/google/start` creates a `google_sign_ins` row (hash of a random `state`, a `nonce`, a PKCE `code_verifier`, the safe `next`, an optional invite-link id, a ten-minute expiry), sets an HttpOnly `SameSite=Lax` cookie holding the state, and redirects to Google with `response_type=code`, `scope=openid email`, `code_challenge_method=S256`, `prompt=select_account`. `GET /auth/google/callback` rejects a missing or different cookie (other browser), consumes the row with one atomic `UPDATE … WHERE state_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING *` (stale or replayed), then exchanges the code. The exchange and the claim checks run before and outside any database transaction; only then does one short transaction resolve the person, ensure the personal deck, link the identity and open the session, so a slow Google never holds the address lock (D505).

**Rationale**: it is the same single-use pattern as `magic_links` (D23), which the team already tests and monitors. The cookie is what proves "the browser that left is the browser that returned"; the row is what proves "once". A stateless signed cookie would need a signing key (a new secret) and could not detect replay.

**Alternatives**: a signed or encrypted cookie only (new secret, no replay detection); implicit flow or Google Identity Services button (a third-party script on our pages, CSP changes, tokens through the browser); a popup (blocked on iOS PWAs, more states).

## D545 — No new dependency; ID-token claims validated, signature not verified

**Decision**: decode the ID token's payload with `Buffer` and `JSON.parse` and check `iss` (`https://accounts.google.com` or `accounts.google.com`, or the configured issuer), `aud` equals the client id, `exp` in the future, `nonce` equals the row's, `sub` present, `email` present, `email_verified === true`. The signature is not verified.

**Rationale**: OIDC Core §3.1.3.7 (step 6) allows skipping the signature check when the ID token is received directly from the token endpoint over TLS, which is the only way it reaches us (server-to-server, client-secret authenticated). Skipping removes a JWT dependency and the JWKS fetch-and-rotate code, which Constitution VII/IX prefer. The claim checks are the part that matters and are unit-tested.

**Alternatives**: `jose` (a new dependency for a check the spec allows us to skip); `google-auth-library` (large, brings its own HTTP stack and credentials model).

**Premise**: the issuer is operator configuration (like `API_URL`). There is no https check in env validation, because the e2e stack runs the production image against an http stand-in. ADR-091 states the premise; a feature that ever accepts an ID token from the browser must verify signatures.

## D546 — Plain `fetch` to the configured issuer; discovery cached

**Decision**: discovery (`/.well-known/openid-configuration`) and the token POST use `fetch` with `AbortSignal.timeout(10_000)`, no redirects followed, response capped by reading `.json()` of a small body. Discovery is cached in process for 24 hours; a failed fetch fails that start (`google_failed`).

**Rationale**: ADR-048 guards URLs a member shares; this URL is operator configuration, exactly the case the repo already treats as plain `fetch` (the dead-man ping and Resend calls). The stand-in for e2e needs the discovery indirection anyway, so it is not extra code.

**Alternatives**: hard-coded Google endpoints (no way to point the e2e stack at a stand-in, and no safe way to test the exchange); `safe-fetch` (an SSRF guard for a host we choose is noise, and its JSON helper is GET-only).

## D547 — Identity by `sub`, then by verified address

**Decision**: `google_identities(user_id, subject unique, created_at)`. On return: (1) a known `sub` whose user is not deleted signs in that user, even if the address changed (a changed address that now belongs to another account records `mismatch` and does not sign in to that account); (2) otherwise a verified address that matches an account signs in that account and inserts the identity, but only when that account has no identity yet (an account with a different `sub` is refused as `identity_conflict`, so a recycled address never takes over a linked account); (3) otherwise the address is unknown and goes to D548. Users are soft-deleted, so a row whose user has `deleted_at` set is ignored by every lookup and replaced when its `sub` links again (`ON CONFLICT (subject) DO UPDATE SET user_id = …` only while the old owner is deleted). No email, name or photo is stored (FR-012).

**Rationale**: `sub` is Google's stable key; the address can change or be recycled. Matching by address second gives existing members a no-mail first sign-in, with the trust level of opening a mail (the spec's Assumption).

**Alternatives**: address only (breaks on address change, dangerous on recycled addresses); an account-settings "connect Google" step first (extra screen and a worse first-run; deferred with the unlink screen).

## D548 — Unknown address through the existing registration

**Decision**: call `signInUser(r, email, requestId)` inside the same transaction as the identity insert, the personal-deck check and the session open. It already implements 055 FR-007/008 (D512): newest waiting deck invite or waitlist invite is the door, nothing is accepted, other invites convert to pending, otherwise `open_sign_in`, refused with `RegistrationClosed` in waitlist mode. Two additions: (a) a waiting link invite (the attempt carries its id) goes through the existing `inviteLinkUser`, fed a row-shaped value (address, link id, next): it locks the link, registers (door `link_invite`, actor the link's creator) only if the link still waits, and joins the person in the same transaction, as the mail does (D472); a link that no longer waits falls through to the normal gate (spec story 4); (b) `register()` takes `method: 'mail' | 'google'`, used only in its decision event.

**Rationale**: the gate must be one piece of code (FR-007, SC-004); duplicating it is how doors drift. Registering without joining would let one single-use link register many people before one of them joined (a waitlist bypass), so registering and joining stay one locked step.

**Alternatives**: a second copy of door logic in a Google service; adding a `google` value to `registration_reason` (the door is who let them in, not how the address was proven; the enum and every consumer would change).

## D549 — Waitlist-only mode

**Decision**: on `RegistrationClosed`, call `waitlist.join({ email, kind: 'other', source: 'sign_in', proven: true, skipRateLimits: true })`: a new entry is created confirmed, and an existing `pending` entry is confirmed in place (the `proven` branch runs before the resend-the-confirm-mail path of `join`), with no mail either way; entries in other states are left as they are. Then redirect to `/auth/error?reason=waitlisted`.

**Rationale**: the double opt-in exists to prove control of the address, which Google just did (spec Clarifications). Leaving the person on `/auth/error` reuses the screen; its `waitlisted` copy is a friendly confirmation, not an error.

**Alternatives**: a new waitlist-confirmation page (new screen for one sentence); still sending the confirm mail (spends the mail Google saves).

## D550 — Where people land

**Decision**: the same rules as a sign-in link: `next` through `safeNextPath` and `callbackSuccessLocation`; the invite token on the start URL is turned into `next=/join?t=` (as D472 does for existing accounts) and, when the link is still waiting, its id is stored on the attempt for D548(a).

## D551 — Rate limits

**Decision**: start counts against `MAGIC_LINK_PER_IP_PER_HOUR` (key `google:start:ip`), return against `CALLBACK_PER_IP_PER_HOUR` (key `google:callback:ip`). A refused start redirects to `/auth/error?reason=google_failed` and records `refused · per_ip`.

**Rationale**: no new variable (Constitution VII); the existing e2e overlay already raises both limits.

## D552 — The button learns it is allowed from `/config`

**Decision**: `appConfigSchema` gains `auth: { google: boolean }`; `SignInForm` receives `googleHref` (or nothing) from `/sign-in` and `JoinScreen`. The anchor is `/api/auth/google/start?next=…` or `?invite=…`, a document navigation.

**Rationale**: `/config` is the existing public, cached (5 min) place for feature flags (Cloudinary name, push key, analytics). A fetch from the page would add CORS-free but pointless round trips.

## D553 — Failure screen

**Decision**: new `/auth/error` reasons `google_cancelled`, `google_failed`, `google_unverified`, `google_off` and `waitlisted`, each with a one-line message and the mail option already on that page; `google_failed` covers stale, replayed, forged, other-browser and provider errors (the person's remedy is identical; the records keep the exact reason).

## D554 — E2E stand-in

**Decision**: `e2e/fake-google/server.mjs` (about 60 lines, no dependencies) serves discovery, an authorize page with a small form (email field, Continue, Cancel, an "email not verified" checkbox) that the Playwright test fills in, and a token endpoint returning an unsigned ID token. Production code never sends `login_hint`. It runs as a service in `infra/docker-compose.e2e.yml`; the overlay sets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_ISSUER_URL` to it. Discovery advertises the browser-reachable authorize URL and the container-internal token URL.

**Rationale**: constitution V allows replacing only third-party hosts at the network edge. Nothing inside Gobbit is faked, and the tests still use real sessions, the real database and the real mailbox for the mail comparisons.

**Alternatives**: Playwright `page.route` (cannot intercept the API container's server-side token call); a real Google test account in CI (secrets, flakiness, and Google bot checks).

## D555 — Scope boundaries

Mail stays for everyone; no unlink; no profile data (spec Clarifications and FR-005, FR-012). Nothing here constrains part 2 (passwords) beyond keeping `google_identities` separate from any future credential table.

## Dependency check (Constitution VII / IX)

| Need | Checked | Result |
|------|---------|--------|
| PKCE, random state and nonce | `crypto.randomBytes`, `createHash('sha256')`, `base64url`; `generateToken` / `hashToken` in `lib/tokens` | reuse, nothing new |
| HTTP to Google | `fetch`, `AbortSignal.timeout` | stdlib |
| JWT decode | `Buffer.from(part, 'base64url')` + `JSON.parse` | stdlib; no signature check (D545) |
| Single-use state | PostgreSQL unique index and atomic `UPDATE … RETURNING` (the `magic_links` pattern) | platform |
| Sign-in, registration, session | `signInUser`, `ensureOnboarding`, `openSessionWith`, `lockAddress`, `waitlist.join` | repo |
| Feature flag to the web | `GET /config` | repo |
| Button, copy, error screen | `SignInForm`, `ButtonLink`, `sign-in-copy.ts`, `/auth/error` | repo |
