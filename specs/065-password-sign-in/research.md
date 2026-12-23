# Research: Password sign-in

Decisions continue the project-wide `D` series (this feature reserves D646–D658 and ADR-098). The one external question was the hashing library (D649); the rest are choices against the existing code.

## D646 — One mailed flow for joining, a first password and a reset; the password is written only with the link

**Decision**: `POST /auth/magic-link` gains an optional `setPassword: true`. It creates and mails a `sign_in` link marked for setting a password. `POST /auth/password` takes that link's token and the new password, and in one transaction consumes the link through the existing `consume` path (gate, waiting invites, link invites, registration, onboarding), writes the credential, ends the person's sessions and opens a new one. No route writes a password on the strength of a session.

**Rationale**: `community-go-list.md` L4 asks for "a magic link that lands on set password". One path means every registration rule, limit and event of the sign-in link holds without a copy. A stolen session cannot take the account over for good. Nothing is stored for an address nobody has proven.

**Alternatives**: a sign-up form that takes the password first and confirms by mail after (stores a password chosen by someone who may not own the address: the classic pre-registration takeover); a "change password" form with the current password (a second path with its own limits and events, for something the mailed link already does); a separate reset-token table (duplicates `magic_links`).

## D647 — A flag on `magic_links`, not a new purpose

**Decision**: `magic_links.sets_password boolean not null default false`, with a CHECK that a flagged row has purpose `sign_in` and no `domain_id`. `GET /auth/callback` refuses a flagged token and `POST /auth/password` refuses an unflagged one, both as `invalid` and both before anything is consumed.

**Rationale**: a password link *is* a sign-in link with one more thing to do. Three existing CHECKs tie invite links and waitlist entries to `purpose = 'sign_in'`; a new enum value would mean rewriting all of them and every `purpose === 'sign_in'` branch.

**Alternatives**: a `password` purpose (above); encoding the intent only in the URL (a sign-in link could be turned into a password link by editing the address bar).

## D648 — The mail opens an app page; address and token travel in the fragment

**Decision**: the mail links to `${APP_URL}/set-password#t=<token>&email=<address>`. The page reads the fragment, shows the address, and sends `{token, email, password}` only when the person presses the button. The API refuses a mismatch between `email` and the link's address before consuming.

**Rationale**: opening must not consume (mail scanners), so an app page with a button, as `/account/reopen` does. The page must show the address and give password managers a username field, and the fragment never reaches Caddy's or Traefik's access log. The server check makes the shown address trustworthy: a doctored link cannot make a person set a password for another account while reading their own address. `/account/reopen` puts its token in the query; that page shows no address, so it is left alone.

**Alternatives**: an endpoint that exchanges the token for the address (a new anonymous route with its own limit, classification and event, to display one string); the query string (an address in access logs).

## D649 — Argon2id through `@node-rs/argon2`

**Decision**: new API dependency `@node-rs/argon2`. Argon2id, 19 MiB memory, 2 iterations, parallelism 1 (the OWASP baseline), held as constants in `auth/password-hash.ts`, the only module that imports the library. The stored value is the standard PHC string, which carries algorithm, parameters and salt.

**Rationale**: the go list names Argon2id. The package is MIT, ships prebuilt binaries as optional dependencies, runs no install script, and hashes off the event loop. Because the string carries its parameters, they can be raised later while old hashes still verify.

**Alternatives**: `argon2` (needs an install script, which the workspace does not allow by default); `node:crypto` scrypt (no dependency, but not what the go list asks, and the parameter encoding and comparison would be ours); `crypto.argon2` (not in Node 22, which the images run); a pure-JS or WASM implementation (slower for the same strength).

**Not done**: re-hashing on sign-in when parameters change. There is one parameter set; the change that introduces a second adds it.

## D650 — Length is the only rule: 12 to 128 code points after NFC

**Decision**: shared constants and one `passwordLength()` helper in `@gobbit/shared/password`, used by the form and the server. The password is NFC-normalised before counting, hashing and verifying; it is never trimmed or otherwise changed. Requests cap the raw string at 512 characters.

**Rationale**: current NIST and OWASP guidance prefers length to composition rules. NFC makes `é` typed on two keyboards the same password. The cap bounds work per request.

**Alternatives**: composition rules, a strength meter, a breached-password lookup (the last two need a dependency or an outbound call; the limits of D652 are the control against guessing). Pruned; see plan.

## D651 — Every sign-in runs one verification and gives one refusal

**Decision**: after the limits, sign-in always verifies exactly one Argon2 hash: the person's, or a fixed dummy hash, made with the same parameters when the module loads, when the identifier is unknown, the account is closed or has no password. All four failures answer the same `401` problem body. The true reason goes only to the decision event.

**Rationale**: message and duration would otherwise tell which addresses have accounts, which the rest of sign-in is careful not to do. A dummy made at first use would make the first unknown identifier after every start take twice as long.

## D652 — Two limits, checked before hashing, IP first

**Decision**: sign-in checks `CALLBACK_PER_IP_PER_HOUR` under its own key, then 10 tries an hour per identifier (`RATE_PASSWORD_PER_IDENTIFIER`, a constant in `@gobbit/shared`), counted on every try, for known and unknown identifiers alike, keyed by the keyed hash of the normalised identifier. Setting a password checks the per-IP limit under its own key. Asking for a link uses the sign-in link's limits and counters.

**Rationale**: IP first, so one blocked address cannot keep using up a member's budget. The identifier limit is what stops guessing spread over many addresses. It pauses password tries only, so it cannot lock a member out. Counting per identifier rather than per account means an address and a username that share a budget never reveal that they belong together; the price is up to 20 tries an hour for someone who knows both, which is nothing against a 12-character minimum.

**Alternatives**: locking the account (a stranger could lock a member out); progressive delays (holds connections, more state); a new env var for the number (constitution VII asks approval for each; precedent for a constant is `RATE_MAGIC_LINK_PER_EMAIL`).

## D653 — Setting a password ends everything issued before it

**Decision**: consuming a flagged link first takes the existing per-address lock (`lockAddress`), as links for waiting invites do. In the transaction that writes the credential, in this order: upsert the credential; expire every unused hand-off link and every other unused password link of that address (`expires_at = now`, the convention of the other `expireUnusedFor…` methods); `sessions.revokeAllForUser`; open one new session. Password sign-in opens its session in a transaction that locks the credential row and checks that its hash is still the one that was verified and that the account is still open; if not, it is an ordinary refusal.

**Rationale**: a hand-off link lets a session on the main address open one on a deck's domain, so one minted just before the reset would outlive it. Without the re-check, a sign-in with the old password that was verified just before the reset would open its session just after. The order matters: a hand-off being used at that moment holds its link row until its session exists, so expiring the links first waits for it and the revocation then sees that session; revoking first would miss it. The address lock is there because two password links of one address submitted together would each hold their own row and wait for the other's, and the database would end one with an error instead of a `410`. Ordinary sign-in links are left alone: they went to the same mailbox that just proved itself. `ing_` ingest tokens are left alone, as "sign out everywhere" does.

## D654 — Always on, main address only, no configuration

**Decision**: no env var and no feature flag. Both new routes are `main-only` in `route-scope.ts`; a `setPassword` link request on a deck host is refused (`400` validation problem, recorded). The web shows the password option only on the main host, as it does Google.

**Rationale**: nothing here depends on the environment. Rolling back is redeploying the previous image: mail link and Google are untouched, and the table is ignored.

**Alternatives**: a password form on deck hosts (a stranger's domain asking for the main account's password teaches people the wrong habit, and 062 deliberately keeps deck-host sessions narrow).

## D655 — A new person is offered a username through the existing profile route

**Decision**: when `POST /auth/password` answers `created: true`, the page shows a second, skippable step that sends `PATCH /me/profile {username}`. No server change.

**Rationale**: shape, reserved names, holds, uniqueness and events already live there. Asking for the username in the first request would put a uniqueness failure inside the transaction that consumes the link.

## D656 — The password form is one press behind the mail form

**Decision**: `SignInForm` keeps its mail form as the first view, unchanged. On the main host a ghost button "Use a password" sits with "Continue with Google" and swaps in `PasswordSignInForm`: identifier, password, "Sign in", "Set or reset password" (the mail form in password mode) and "Email me a link instead". Copy is the typed `Record<Language, …>` in `sign-in-copy.ts`. Settings gets a "Password" section with one button that mails a link to the member's own address. After either password form succeeds, the web calls `queryClient.clear()` and `clearLastDeck()` before it moves on.

**Rationale**: the mail form works for everybody, so it stays first; existing labels and tests hold. Settings does not say whether a password exists, so `/me` does not change and an open session tells a passer-by nothing. The mail link arrives by a page load, which refetches everything; these forms stay inside the app, so without the clearing a second person on a shared device would see the previous member's cached decks.

## D657 — Two new decision events, one new field

**Decision**: `auth.password_set` and `auth.password_sign_in`, and an `intent: 'password'` field on `auth.magic_link`. Refusal reasons are closed sets in `auth.events.ts`.

**Rationale**: constitution VIII. The mail keeps kind `sign_in`; the event tells the two apart, and a new mail kind would touch the mail record and metrics for no question anyone asks.

## D658 — The credential is described in the export, never included

**Decision**: `password_credentials` is classified like `google_identities` (`export`, `erase`; "described only, never the secret"). The export gains `password: { setAt, changedAt } | null`. Erasure is the FK cascade.

**Rationale**: the member is entitled to know it exists; a hash in a downloaded file is an offline guessing target.
