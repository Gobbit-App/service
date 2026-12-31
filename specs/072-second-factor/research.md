# Research: Second step at sign-in

Decisions continue the project series at D718. The durable ones become ADR-104 (one ADR: the role in force, the pending session, the key at rest, the remembered device). Code facts were read on `main` @ `5776ee5`.

## D718 — Enforce at use, by lowering the role in force

**Decision**: The stored role never changes. In a deck that is not personal, a maintainer or owner whose session has no passed second step gets the role `editor` from the one function every access check goes through (`resolveRole`). Having no method is the only way to be in that state, because a person with a method cannot use a session before passing (D720).

**Rationale**: One rule in one place covers every present and future permission, the private-category filter, lists and the deck DTO, and the web hides tools by itself because it already gates on `deck.role`. Promotions, invites, hand-overs, heirs and an administrator's owner assignment need no rule of their own.

**Alternatives considered**: Refusing the promotion until the person has a method (blocks hand-over and heirs, and leaves existing maintainers unenforced). Blocking the whole app (punishes reading). Listing the protected permissions one by one (a new permission would be unprotected until someone remembers).

## D719 — Session state is one timestamp

**Decision**: `sessions.second_step_at` is null until the session passes. Three states: set → **passed**; null and the person has a method → **pending**; null and no method → **none**. "Has a method" is read with the session on each request (`EXISTS` on a confirmed app or a passkey, both by primary key or index). The session row is upgraded in place.

**Rationale**: A method added on one device makes the person's other sessions pending with no write to them (FR-015). The token is random, made by the server and stored hashed, so there is no session for an attacker to fix beforehand and nothing gained by rotating it.

**Alternatives considered**: A `state` column (has to be updated on all sessions when a method is added). A flag on `users` (a second copy of a fact that two tables already hold). A separate short-lived "half session" cookie (a second credential, on two kinds of host).

## D720 — A pending session is refused by default

**Decision**: A middleware beside `routeScope`, using the same `ROUTE_CLASSES`:

- on `anon`, `auth` and `main-only` routes a pending session is ignored: the request goes on as signed out;
- on the short list `PENDING_ROUTES` (sign out, second-step status, code, passkey options, passkey answer) it is kept;
- on everything else, unclassified routes included, it answers 403 `/problems/second-step-required` with `reason: "pending"`, administration routes too: a pending person learns nothing about who administers.

Only a session can be pending. A request with an `ing_` token has none and passes the middleware; D729 covers it.

`POST /auth/reopen` works from the mailed token and is treated like an `auth` route here.

**Rationale**: Fails closed for new routes; the existing test that every route has a class covers them. Ignoring the session on anonymous routes stops a pending session from learning, through a public page's redirect, that the person is a member of a deck. Every way of signing in stays unchanged: each opens a session as today, and the session is pending by itself.

**Alternatives considered**: A check in each way of signing in (five places, and the next one forgets). Not opening the session until the second step is passed (every sign-in route would need a new answer and the hand-off of `next` rebuilt).

## D721 — Two names for a role

**Decision**: `resolveRole` returns the role in force and needs `stepPassed` on the user and `kind` on the deck, so typecheck lists every caller. `heldRole` returns the stored role; a test allow-lists its callers:

| Caller | Why the stored role |
|--------|---------------------|
| `access/inviter.ts` | the question is whether the inviter is still an owner |
| `auth.service` hand-off issue and use | membership only |
| `invite-links.repo` | "already a member" |
| `public-pages.service` | member or stranger only |
| `access/authorize.ts` | to answer "second step needed" rather than "not allowed" |
| `ingest/sharer-role.ts` | returns both: the role in force for reading categories and for publishing, the stored one only for the reason of a held share (D729) |
| `reminders.repo.deckMembers` | returns both: the role in force for every audience, the stored one only to find the owners a reminder falls back to |

`decks.repo.listForUser` returns `heldRole` in place of `role`, so its three callers (deck list, Saved, pending and coming up) must convert. The ingest job view, the account export (`account-export.repo`) and the answer of `decks.create` use the role in force. When a permission fails only because the role is lowered, `authorize` answers the same 403 problem with `reason: "not_set_up"`.

**Notices** carry the title of a card, so their audience uses the role in force too. The worker has no session, so there the role counts when the person has a method; whoever has one can only be signed in after passing it, or can do nothing. `deckMembers` is the one source for reminders, event notices, the pending list and report notices, so the change is made there. A reminder that is already planned must be checked again when it is sent: `reminderOutgoing` looks only at `stillDue` today, so it gets the check `eventOutgoing` already has and drops the delivery as `stale` when the person may no longer dismiss the reminder. A lowered maintainer still gets notices about cards an editor may see.

A reminder with nobody left to dismiss it falls back to the deck's owners. The fallback looks for stored owners and keeps those who can still act on the card at their role in force (`canStillAct`), which changes nothing for an owner who is not lowered. When every owner is lowered and the card is only in private categories, nobody is notified: the owners left out are recorded like everyone else (below). The reminder is claimed once as today, so nothing is sent late; the card stays due and an owner finds it in the pending list after the setup.

Whoever would be notified with the stored role and is not with the role in force is recorded once with the existing `skipped · ineligible`, for reminders (`reminder.notify`) and event notices (`event.notice`). The planner gets that list by running the same audience rule on the stored roles.

## D722 — App codes with `node:crypto`

**Decision**: RFC 6238 with SHA-1, 6 digits, 30 seconds, one step either side; a 20-byte random key; the compare is constant-time. A code is accepted only when its step is greater than `last_step`, updated in the same transaction.

**Rationale**: About 25 lines over `createHmac`, checked against the RFC's test vectors; SHA-1 and 6 digits are what all common apps support. Constitution IX: the platform does it.

**Alternatives considered**: `otpauth` and `otplib` (a dependency for those lines, and neither stores the used step).

## D723 — The app key is sealed with a new server key

**Decision**: AES-256-GCM with a key derived (HKDF-SHA-256) from a new variable `SECOND_STEP_KEY`, a random 12-byte nonce, and the user id as additional data. At least 32 characters; required in production; a fixed development default as `LOG_HASH_KEY` has. The maintainer approved it on 2026-12-31 (constitution VII).

**Rationale**: Unlike a password, an app key has to be read back, so it cannot be hashed. Database backups are kept away from the server; without this, one backup holds everything needed to make codes for every account (FR-027).

**Alternatives considered**: Plain text (fails FR-027). Deriving from `LOG_HASH_KEY` (that key may be changed freely today; a change would then break every app). Passkeys only (no secret to protect, but the request names the app, and it is what works on every device). Support for two keys during a change (not built: after a change, people use a passkey or a recovery code and set the app up again).

## D724 — Passkeys

**Decision**: `@simplewebauthn/server` 14.x (new dependency of `apps/api`, MIT). Relying party = the host of `APP_URL`; expected origin = the origin of `APP_URL`. Attestation `none`, resident key `preferred`, user verification `preferred` and not required. The user handle is the user id; the label the device shows is the username or the address. In the browser, the platform's own JSON helpers (`PublicKeyCredential.parseCreationOptionsFromJSON`, `parseRequestOptionsFromJSON`, `toJSON`); without them, the passkey option says it is not available. Challenges are one row per session, five minutes, deleted when read. A counter that goes back is refused; synced passkeys always send 0, and 0 after 0 is accepted.

**Rationale**: Checking a passkey means CBOR, COSE keys and several signature formats: a standard library problem, not ours. The browser side is native in current Chrome, Safari and Firefox, so no browser library. User verification is not required because the first step has already been passed; possession is the second.

**Alternatives considered**: Passkeys on deck domains through related origins (a list that must name every customer domain, not supported everywhere). `@simplewebauthn/browser` (helps only older browsers, which still have the app).

## D725 — Recovery codes

**Decision**: Ten codes of 80 random bits, written `xxxx-xxxx-xxxx-xxxx` in lower-case base32, stored as SHA-256, compared after dropping spaces, dashes and case. Made when the first method is saved, returned once in that answer. Same field and same route as the app code: six digits is an app code, anything else is a recovery code.

**Rationale**: 80 bits cannot be searched, so a slow hash adds nothing.

## D726 — Limits

**Decision**: Ten app codes and ten recovery codes per person per hour through `rateLimits.check`, before the code is looked at; setup confirmations count as app codes there, but do not change `wrong_in_a_row`. `authenticator_apps.wrong_in_a_row` pauses the app at 50. Constants in `@gobbit/shared/limits`, no environment variables. The count must survive the refusal: the transaction returns the result and the error is thrown after commit.

**Rationale**: With three steps accepted, 50 tries succeed with a chance of about 1 in 6,700 (SC-008). Only someone who already passed the first step can use up these tries, and a passkey is never limited. Reaching 50 mails the person: someone has their first step and is guessing.

## D727 — Changing methods

**Decision**: Adding or removing a method, or new recovery codes, needs `second_step_at` within ten minutes when a method exists; otherwise 403 `second-step-required` with `reason: "not_fresh"`. Second-step routes accept cookie sessions only. All writes take the address lock that `auth.service.consume` takes, then the user row `FOR UPDATE`, so no sign-in slips between. Removing the last method deletes recovery codes, voids unused hand-off links and clears `second_step_at` on all of the person's sessions. Removing any method forgets the remembered devices (D733). Every change mails the person after commit, with the existing mail kind `other`.

**Rationale**: `second_step_at` already says when the step was passed; no new state.

## D728 — Sessions made from sessions

**Decision**: `POST /auth/token-exchange` copies `second_step_at` to the new bearer session. It reads the value again and opens the session in one transaction under the address lock, so removing the last method at the same moment cannot leave a confirmed session behind. A hand-off to a deck domain carries it in `magic_links.second_step_at` (allowed on hand-off rows only), issued under the same lock; `createHandoff` gets the session for this. All other links open a session with null.

## D729 — Shares without a session

**Decision**: A share counts as passed when the session or token it came from had passed a second step, and the person has a method. For an `ing_` token, which is also the mail-in address, that is `ingest_tokens.second_step_at`: copied from the session that makes the token, never set later, and cleared for all tokens of the person when the last method is removed and on a reset. The worker sees only the stored share, so `ingest.service.submit` writes `stepPassed: true` into `ingest_jobs.raw` from the resolved caller, never from the request, as it does for `smartShare`. A retry and the sweep reuse the stored share and so its flag. A share without the flag, also one queued during the deploy, is treated as not passed. Imports never publish directly and need no flag. A share that the stored role could publish directly and the role in force cannot is held as `held_second_step`, a new value of the existing outcome list. `stepPassed` is filled where the sender is read: in `ingest-tokens.repo.ts` from the token, in `sharer-role.ts` from the flag, both together with "has a method". The worker asks for the sharer's role in two places: `auto-publish.ts`, and `jobs/ingest.ts`, which picks the categories and example cards the extraction may see. The second uses the role in force, or a lowered sharer would be shown private categories.

**Rationale**: These senders cannot answer a prompt. Looking only at whether the person has a method now would let a token made earlier, perhaps by someone who was in the mailbox, publish directly and be shown private categories without any step. This is the rule of D728 for sessions made from a session. `held_not_publisher` would tell an owner they are not allowed to publish in their own deck.

**Alternatives considered**: Revoking all share tokens at the first setup (every Shortcut and mail address stops on the day someone does the right thing; now they keep working and wait for review). A column on `ingest_jobs` (the stored share already carries such a flag).

## D730 — Platform administrators

**Decision**: `platformAdmins.require` also needs a passed second step, checked after the allow-list so others still get the 404. `POST /admin/second-step-reset` takes an address and needs `second_step_at` within ten minutes. It also deletes the person's push subscriptions, as `account-deletions.repo.ts` does, or a lost phone keeps getting notices. Share tokens stay but lose their `second_step_at`, so they can only propose, also after a new setup (D729), and the mail tells the person to look them over. Closing an account that owns a deck that is not personal needs a second step, a recent one since D734.

**Rationale**: An administrator can take the second step off anyone; doing that with a mailbox alone would undo the feature. This settles the "second factor" part of the Phase 18 question; shorter sessions and the domain question stay open there.

## D731 — Web

**Decision**: The query client's `onError`, next to the `account-action` case, sends `reason: pending` and `not_fresh` to `/second-step?next=<here>`; `not_set_up` shows its message where the action was and refetches the deck. The deck DTO gets an optional `heldRole`, present only when lowered; the notice shows on it. The QR code is drawn from `uqr` (0.1.x, MIT, no dependencies) as an SVG path inside the lazy settings page.

**Alternatives considered**: Drawing the QR code on the server (the key would travel twice). Writing an encoder (several hundred lines).

## D732 — Deploy day

**Decision**: The rule holds from the first deploy; there is no switch and no grace period. Operators write to maintainers and owners first.

**Rationale**: A switch is a variable to approve, test in both states and remove. Nothing is lost in the meantime: people read and contribute, shares wait for review, and setup takes minutes.

## D733 — Remembering a device for 14 days

**Decision**: The maintainer asked for it, with 14 days. With `remember`, passing the second step makes a random 32-byte token: the cookie holds the token, `remembered_devices` its SHA-256 with the person, the address (`domain_id`, as in `sessions`), the time of the pass and the end, 14 days later and never moved. The row is written in the transaction of the pass.

- **One check**: `session-auth`, after it has resolved a cookie session that is pending and only when a device cookie came along. Under the address lock and the user row lock of D727 it looks for a row with this hash, this person, this `domain_id` and an end in the future, checks that a method still exists, and sets `sessions.second_step_at` where it is null and the session is not revoked. Then the request goes on as passed. A parallel request that finds it set already reads the value again.
- **The time of the real pass** is copied, not the current time. Changing methods and the administrator reset therefore still ask (`not_fresh`) with no extra state. Signing in again within ten minutes of the real pass counts as fresh, which is what the rule means.
- **Forgetting** sits where sessions end: `sessions.repo.revokeAllForUser` and `revokeForDomain` end the sessions first and delete the rows second, in one transaction. They return both counts, so that each caller can record how many devices were forgotten. A pass that is under way updates its session row on the condition that it is not revoked, so either it finds the session ended and writes no device, or its device is there to be deleted. `auth.service.logoutAll` has no event today and gets one.
- **Any method removed** forgets the devices: the usual reason is a lost phone or laptop, and there is no way to tell which device was which.
- **The cookie** has no Domain on the main address, like `googleAttemptCookie`, and the `__Host-` prefix on a deck domain. A failed domain is no longer ours but still gets the cookie from browsers, so its rows go with its sessions.

**Rationale**: The table makes forgetting possible, and a leaked database holds only hashes. A single check covers every way of signing in, the next one included (D720).

**Alternatives considered**: A signed cookie without a table (cannot be forgotten, and would use `SECOND_STEP_KEY` for something it was not approved for). Extending the time at each sign-in (a device in use would never be asked again). Keeping the session at sign-out (signing out must end it). Setting the current time on the session (a stolen remembered device could then remove the methods). Main address only (people on a deck's domain would be asked every time).

## D734 — A recent second step for sensitive changes

**Decision**: The maintainer asked for it, and on 2027-01-01 for the time to be set by the variable `SENSITIVE_SECOND_CHECK_WINDOW`, with a default of four hours. It is compared with `sessions.second_step_at`, for both groups. No new column, cookie or event: an old pass answers the existing `not_fresh`, and the existing page renews it.

- **The value** is a whole number of hours, 1 to 24, default 4 (`SENSITIVE_SECOND_CHECK_WINDOW_DEFAULT` in `@gobbit/shared/limits`). The name does not say the unit, so the upper bound matters: `240`, meant as minutes, stops the start instead of making the window ten days. An empty value means the default, as for the other optional variables. The ten minutes of D730 stay a constant.
- **One helper**, `access/recent-step.ts`, called after the permission is settled: after `authorize`, and for handing over after the comparison of the account. It does nothing in a personal deck. It applies when the change is in the closed list of contracts/api.md, or when the deck is communal and the caller is a platform administrator. Then no pass answers `not_set_up` and an old one `not_fresh`. The order is therefore: 404, permission, second step.
- **By field**: `PATCH` of a deck or a category is sensitive when a sensitive field is in the body, whether or not its value changes. The same goes for a new category: `visibility` in the body is asked, or a deck could show a new public category with an old pass. The app does not send it. The settings screen sends one field at a time. A mixed body is refused as a whole.
- **Handing over** authorizes `deck.read` and then compares the account, so lowering the role (D721) did not stop an owner without a second step. The helper does.
- **Members and invites**: every write, also removing and cancelling. An exception for the changes that take access away would need its own rule and saves one prompt.
- **Administration**: `platformAdmins.require` asks for the recent pass on every method but GET, so a new route is covered by itself. The reset keeps the ten minutes of D730. Administrators have no power over a deck's settings through the administration, so the communal rule sits in the helper.
- **Closing an account** that owns a deck that is not personal uses the same window, or it would be a way around "delete the deck".
- **Sessions that cannot renew**: a bearer session copies the time (D728) and loses the sensitive changes when the window is over; the import tool only makes cards. On a deck domain a person with only passkeys goes to the main address, whose page asks also in a passed session, and the hand-off brings the new time back.

**Rationale**: Four hours cover one sitting. Eight cover a working day, so the prompt would almost coincide with signing in and protect little against a session left open. An operator who sees it differently changes the variable.

**Alternatives considered**: Ten minutes as for the methods (asks several times while someone sets up a deck). Different times for the two groups (two rules to explain, no gain). Everything a maintainer may do (publishing would ask every day). Extending the time with use (an open session would never be asked). A flag on each permission (`deck.update` covers both the name and the address).

## Past bugs that shaped this

- `2026-12-27-deck-host-404-loses-card`: the way through the second step keeps `next`, tested on both kinds of host.
- `2026-12-29-menu-links-on-deck-host`: the notice and settings links on a deck domain go to the main address.
- `2026-12-23-sign-in-button-staircase`, `2026-12-29-button-rows-wrap`: one `ButtonRow`, equal sizes, checked at 412 px.
- `2026-12-16-racy-button-assertion`: e2e waits for the result, not the button state.
