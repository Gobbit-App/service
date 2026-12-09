# Research: Self-serve export and delete (060)

Decisions D570–D584 and ADR-093 (reserved in `specs/README.md`; D556–D560 are left alone). D570 and D576–D577 become ADR-093 at close-out: they change how a person and a deck's ownership end, which outlives the feature. The rest are recorded in `docs/design/privacy.md` (new) at close-out.

Facts below were read from `main` @ `16a821e` (058 merged, latest migration `0038_google_sign_in`).

## D570 — Close now, erase later: `users.deleted_at` plus an `account_deletions` row; erasure deletes the account

- **Decision**: confirming deletion **closes** the account by setting `users.deleted_at` and inserting an `account_deletions` row (see [data-model.md](data-model.md)) with `erase_after = closed_at + ACCOUNT_UNDO_DAYS` (7, code constant). When the window ends, the `erase-accounts` job **erases** it by hard-deleting the `accounts` row. The cascade removes the user, the personal deck, any shared deck still owned by the account, and everything that cascades from the user (sessions, Google identities, memberships, favorites, event mutes, notification deliveries, push subscriptions, ingest tokens, consent events). Records that outlive the person have `ON DELETE SET NULL` user FKs and keep no link back: `items.created_by`, `item_events.actor_user_id`, `ingest_jobs.user_id`/`reviewed_by`, `search_queries.user_id`, `llm_calls.user_id`, `survey_responses.user_id`, `profile_events.user_id`, `assets.owner_user_id`/`uploaded_by`, invite and waitlist actor columns.
- **Rationale**:
  - Every member read already skips `deleted_at` users. Sessions stop through `sessions.repo.findActiveByTokenHash`, which inner-joins live users. Memberships, notifications, reminders, ingest tokens, invite links (D531) and Google sign-in all filter it too. So closing is one column plus the cleanups in D573, and undo is clearing that column.
  - A hard delete is what FR-010 asks for ("erased, not only marked") and what SC-004 checks. The FKs already encode which records go with the person and which stay unlinked, so erasure needs no per-table scrub code.
  - Cards in decks that stay already render the placeholder creator when `created_by` is null (`member-summaries.cardCreator`), which is FR-009 with no change.
- **Alternatives considered**:
  - Scrubbing the user row in place and keeping a tombstone: rejected. It means writing per-column scrub code that drifts as columns are added, and the row keeps the id that analytics and logs hold.
  - Erasing at once with no window: rejected by clarification Q2.
  - A `closed_at` column separate from `deleted_at`: rejected. `deleted_at` already means "not a live user" to every read.

## D571 — Erasure order, what lies outside the cascade, and retries

- **Decision**: the job `erase-accounts` runs daily (`ACCOUNT_ERASE_CRON = '30 4 * * *'` in `@gobbit/shared`). It works through `account_deletions` rows with `erase_after <= now()`, `undone_at IS NULL` and `erased_at IS NULL`. For each row:
  1. **Claim** the row with `UPDATE … SET erasing_at = now() WHERE id = $1 AND undone_at IS NULL AND erased_at IS NULL RETURNING *`. Undo (D575) claims the same row with the opposite condition, so exactly one of them wins.
  2. **Decks to remove**: only the decks this close took offline, i.e. `decks.deleted_at = users.deleted_at`. No re-check is needed: those decks have been offline since close, so nobody can join them, and a deck handed over or waiting is never touched (SC-007).
  3. **Delete media before the database** (each step is idempotent, so a failure retries cleanly):
     - `media.deleteForDeck(deckId)` for the personal deck and every deck from step 2 (never a deck handed over or waiting);
     - `MediaStore.deleteByPrefix('gobbit/profiles/<userId>')` for the avatar.
  4. **One transaction**:
     - delete the person's `proposed` items in other decks (FR-009);
     - delete `magic_links`, `deck_invites` and `waitlist_entries` rows with the address, since these carry the email with no FK;
     - null `raw` and `normalized` on the person's `ingest_jobs` (an email-in share holds the sender's address, and the 30-day null comes later than the window), and delete `rate_limit_counters` rows whose key holds the user id;
     - insert a `username_holds` row for the username (`released_by` null, `hold_until = now + USERNAME_HOLD_DAYS`);
     - delete the `accounts` row (cascade);
     - set `account_deletions.erased_at`, clear `user_id` (set null by the FK) and `undo_token_hash`.
  5. A failure leaves `erased_at` null. The next run retries and records `account.erase · failed`. A row still unerased a day past `erase_after` records `account.erase · overdue` (alert).
- **Username hold**: today `username_holds.released_by` cascades from users, so the hold would vanish with the user. Migration `0039` changes that FK to `ON DELETE SET NULL` and rewrites the guard `users_username_hold_guard_fn()` to use `released_by IS DISTINCT FROM NEW.id`, so a hold with no releaser refuses everyone. During the window the closed user still owns the username, through the non-partial `users_username_lower_uq`.
- **Rationale**: the cascade cannot reach Cloudinary or the three email-only tables. Deleting media first and rows second means a crash can at worst leave rows whose media is gone, and the next run then finishes the rows. The reverse order would leave orphaned images nobody can find (the avatar has no `assets` row reference once the user is gone).
- **Alternatives considered**:
  - Letting `media-sweep` collect the images later: rejected. Per-deck items under deleted decks have no sweep path, and a decks prefix delete already exists.
  - An hourly cron: rejected. The window is counted in days, and a daily run also gives the waiting-deck reminder (D577) its cadence.

## D572 — A closed address is refused at register and silenced at the mailer

During the window `users_email_active_uq` (partial) and every live-only lookup treat the address as unknown. Without a guard, it would flow into waitlist joins, invites and registration. FR-022 and FR-012 need it to do nothing and receive nothing.

- **Decision**: three guards, all keyed on `users.repo.findClosedByEmail(email)` (a user with this address and `deleted_at IS NOT NULL`; before erasure that is exactly "closed", since nothing else sets `deleted_at`):
  1. **`users.service.register`** refuses with a new `AccountClosed` error and records `users.register · refused · account_closed`. It is distinct from `RegistrationClosed`, so 058's Google fallback (D549) does not put the address on the waitlist. Every door that registers inherits it: the invite callback, link invites, the waitlist invite and Google. The Google callback maps it to the existing `/auth/error?reason=closed`.
  2. **`auth.service.requestMagicLink`** and **`waitlist.service.join`** check first and drop quietly with the same answer as any other request: `auth.magic_link · dropped · account_closed` and `waitlist.join · dropped · account_closed`. No magic link row, no waitlist entry and no mail are created. This covers the sign-in form, the sign-in gate and the landing form.
  3. **The mailer**: `createClosedAddressMailer(mailer, deps)` wraps the configured mailer once in `services/index.ts` and in the worker. A send to a closed address is dropped with `mail.send · dropped · account_closed`, unless the call passes `allowClosed: true`, which only the closing mail does. This catches every other path (an invite typed by a deck owner, a waitlist admin invite, reminders) without touching each one. An invite row typed during the window is still created as today, so the answer reveals nothing, and it is deleted at erasure (D571).
- **Rationale**: one refusal point (`register`) and one silence point (the mailer) instead of a check per door, plus the two entry points that would otherwise create rows carrying the address.
- **Alternatives considered**:
  - Making `users_email_active_uq` non-partial during the window: rejected. Lookups are live-only anyway, so it would not stop the waitlist or invite paths.
  - Answering invites to a closed address with an error: rejected. It tells a deck owner the person closed their account.

## D573 — What closing does, in one transaction

- **Decision**: `account.service.close(user, input, ctx)`:
  1. Refuse a platform admin (`platformAdmins.is(user)`): `403 /problems/platform-admin`, event `account.delete · refused · platform_admin` (FR-013).
  2. Lock the user row, then settle owned decks (D574): hand-overs (D576, `keepFormerOwner: true`), waiting decks (D577, the former owner keeps an `owner` membership); solo decks are soft-deleted (`decks.deleted_at`) and purged after commit, and erasure hard-deletes them. All three are hidden or offline while the account is closed and back on undo (2026-12-07).
  3. Set `users.deleted_at`.
  4. `sessions.revokeAllForUser`; delete the person's `push_subscriptions` and `ingest_tokens` (FR-021: they do not come back on undo).
  5. Cancel pending `deck_invites` to the address (`cancelled_at`, `cancelled_by` null), and delete unused `magic_links` for it. An already mailed sign-in link must not work: with the gate open, its callback would register a new account.
  6. Insert `account_deletions` (token hash, `erase_after`, counts).
  7. Send the closing mail (`allowClosed: true`, idempotency key = deletion id) as the last step **inside** the transaction. The undo token exists only in this mail and every later mail to the address is dropped, so a close whose mail failed must not commit: a send error rolls everything back and the route answers `503 /problems/unavailable` (existing helper, "try again"). If the commit fails after the send, the link answers 410, which harms nothing. Holding the transaction across one mail call is fine at a few deletions a month.

  After commit: clear the cookie, send the hand-over and waiting mails, and record `account.delete · closed`.
- **During the window** the person's cards already show "Member": `member-summaries` leaves deleted users out of its map, so `cardCreator` gives the placeholder with no photo while `created_by` still points at them.
- **Rationale**: steps 3–6 are what FR-006 names. Invites the person sent need nothing: an invite or link already stops once its inviter is not a live owner (D531, `inviterStillOwner`, `creatorIsOwner`).
- **Alternatives considered**:
  - Soft-deleting memberships: rejected. Reads skip deleted users already, and undo would have to restore them.

## D574 — The delete screen shows the server's plan; confirm must match it

- **Decision**: `GET /me/deletion` returns what would happen now:
  - `blocked: 'platform_admin' | null`;
  - `decks`: each live non-personal deck the account owns, with:
    - `outcome`, the default: `handover` (it has live accepted co-owners), `waiting` (it has other live accepted members, none of them co-owners) or `removed` (no other member);
    - `members` (`{ userId, name, role }`, co-owners first, each group by `accepted_at`): every live accepted member, any of whom can be the heir (2026-12-07); a member with role `owner` is a co-owner, so the screen derives "has a co-owner" from this list;
    - `heirUserId`: the default, the longest-standing co-owner, else `null`.

  `POST /me/deletion` takes `{ confirm: true, acknowledged?: true, decks: [{ deckId, outcome, heirUserId? }] }`. The person may turn `waiting` into `handover` by choosing a member; a deck with a co-owner must be `handover` (422 `co_owner_must_inherit`), and `removed` stays `removed`. `acknowledged` is required when any deck is `waiting` or `removed` (422 `not_acknowledged`, FR-023); the screen shows the consequences and a separate "I understand" toggle before the confirm. The service recomputes the plan inside the transaction, with deck rows locked. If the set of decks differs, a deck's members change its allowed outcomes, or a chosen heir is no longer a live accepted member, it answers `409 /problems/deletion-changed`, records `account.delete · refused · changed`, and the screen refetches (edge case "chosen heir leaves"). Every person query filters `users.deleted_at IS NULL`.
- **Rationale**: the person confirms exactly what they saw. The 409 keeps a stale screen from handing a deck to someone who left.
- **Alternatives considered**:
  - Accepting only heirs and computing the rest silently: rejected. A deck could move from "handover" to "waiting" between view and confirm with no one noticing.

## D575 — Undo is a page with one button, not a link that acts

- **Decision**: the closing mail links to `${APP_URL}/account/reopen?t=<token>`. The token is 32 random bytes from `generateToken`, stored as `hashToken`, and kept in the query, not the path (D471 rule). The SPA page shows "Reopen my account" (sibling: `JoinScreen`). Its button sends `POST /auth/reopen { token }`, which:
  1. claims the row with `UPDATE account_deletions SET undone_at = now() WHERE undo_token_hash = $1 AND undone_at IS NULL AND erased_at IS NULL AND erasing_at IS NULL AND erase_after > now() RETURNING *`;
  2. restores the solo decks this close took offline: `decks.deleted_at` cleared where the deck belongs to the account and `decks.deleted_at = users.deleted_at` (both set in the close transaction, where `now()` is constant, so decks the person deleted earlier stay deleted), then `purgeDeck` after commit;
  3. clears `users.deleted_at`, which also brings back the hidden `owner` memberships on handed-over and waiting decks;
  4. opens a cookie session (`openSessionWith`);
  5. answers 204 and records `account.reopen · reopened`.

  Any miss (unknown, used, expired, erasing, erased) answers `410 /problems/account-gone`, recorded as `account.reopen · refused · gone`; the page says the account no longer exists. Rate limited per IP (`MAGIC_LINK_PER_IP_PER_HOUR`, reused).
- **Rationale**: mail scanners prefetch GET links. A mutating GET would silently undo a deletion. Making the claim atomic against the same row as erasure (D571) means undo and erasure can never both happen.
- **Alternatives considered**:
  - A GET callback like the magic link: rejected for the prefetch reason.
  - Making undo sign the person in through the ordinary magic link: rejected. Sign-in is closed during the window (FR-022).

## D576 — Hand-over moves `decks.owner_account_id`; one audit table covers every owner change

- **Decision**: `decks.service.handOver(actor, deckId, toUserId, reason)`, in one transaction:
  1. lock the deck;
  2. check:
     - the deck is live and not personal;
     - the actor's account owns it, or it is waiting and the actor is a platform admin;
     - the target is a live accepted member of the deck (not pending, `users.deleted_at IS NULL`);
  3. soft-delete the target's membership;
  4. set `decks.owner_account_id = target.account_id`, `owner_waiting_since = null`;
  5. upsert an accepted `owner` membership for the former owner when `keepFormerOwner` is true: an owner's hand-over and a deletion hand-over (hidden while the account is closed, back on undo); an admin assignment of a waiting deck passes false. This must come after step 4, because `memberships_reject_owner_account` (0005) fires on membership writes and would refuse it while they still own the deck;
  6. insert a `deck_owner_changes` row (data-model).

  After commit: mail the new owner (`MAIL_COPY[deck.language]`), `purgeDeck`, and record `deck.owner_change`. Reasons: `owner` (Story 4), `deletion_default`, `deletion_choice`, `admin`. Route: `PUT /decks/{id}/owner { userId }`. The permission is a resource rule next to D50's `deck.delete` (`accountOwnerRequired('deck.handover')`), not a `can()` matrix entry.
- **Rationale**: ownership already means "users of `owner_account_id`" (`resolveRole`), and one user is one account, so moving the column moves ownership and the delete right with it (FR-017), with no new role.
- **Audit row**: the `deck_owner_changes` FKs are `deck_id` → decks `ON DELETE SET NULL`, and the user columns are `SET NULL`. That way the row survives the deck's deletion and the people's erasure (advisor), as `item_events` would not.
- **Alternatives considered**:
  - An `owner` membership plus a "primary owner" flag: rejected. It needs a second notion of owner in `resolveRole` and in D50.
  - An acceptance step: rejected by the spec (Assumptions).

## D577 — A waiting deck has no owning account

- **Decision**: `decks.owner_account_id` becomes nullable, and a new column `decks.owner_waiting_since timestamptz` is added, with these CHECKs:
  - `decks_waiting_chk`: `(owner_account_id IS NULL) = (owner_waiting_since IS NOT NULL)`;
  - `decks_personal_owned_chk`: `kind <> 'personal' OR owner_account_id IS NOT NULL`.

  A deck starts waiting only at close (D574 `waiting`). This writes a `deck_owner_changes` row (`reason = 'waiting'`, no `to_user_id`), records `deck.owner_waiting · started`, and mails every address on `PLATFORM_ADMINS` (English). `resolveRole` gives nobody the implicit owner role, so nobody passes `deck.delete` or `deck.handover`, while memberships keep working (FR-018). Each daily `erase-accounts` run records `deck.owner_waiting · still` with `waitingDays` for every waiting deck. The alert fires when `waitingDays > 7`, as a monitoring threshold rather than an env var (see the plan's Operator controls).
- **Rationale**: "no owner" stated as no owner, so the database enforces it and code cannot pretend otherwise. A placeholder "platform" account would make every admin an implicit owner and confuse D50.
- **Watch-outs** (advisor): typecheck finds `deck.ownerAccountId` uses, but **inner joins through the owner account** would silently hide a waiting deck. Every join and every `listByAccount(deck.ownerAccountId)` gets reviewed: the deck list, the members list (implicit owner first), `guardLastOwner`, `inviterStillOwner`, `creatorIsOwner`, the public deck, notifications and `/admin/decks`. `waiting-deck.int.test.ts` proves a waiting deck still lists, reads, searches, shows members and sends reminders.
- **Alternatives considered**:
  - Keeping the closed account as owner until erasure: rejected. The undo would hand the deck back (the spec says it stays waiting), and the erasure cascade would delete it.

## D578 — Admins assign owners in a small `/admin/decks` screen

- **Decision**: these routes sit beside `GET /admin/decks` in `routes/admin-decks.ts`, behind the existing `/admin/*` guard:
  - `GET /admin/decks/waiting`: waiting decks with `waitingSince`, member count and live accepted members (`userId`, name, role, joined);
  - `PUT /admin/decks/{id}/owner { userId }`: D576 with `reason = 'admin'`;
  - `DELETE /admin/decks/{id}`: waiting decks only (edge case "loses its last member"). It reuses `decks.repo.softDelete`, `purgeDeck` and `deleteMedia`, with event `admin.deck_delete`.

  Web: `routes/admin.decks.tsx` and `admin/WaitingDecksScreen.tsx`, linked from Settings' Platform section, copying `WaitlistScreen` and `WaitlistRow`.
- **Alternatives considered**: waiting for H14's back office. Rejected: FR-019 needs it now, and the waitlist screen is the pattern H14 will grow from.

## D579 — Export is one synchronous JSON document built from an allow-list schema

- **Decision**: `GET /me/export` returns `application/json` matching `accountExportSchema` in `@gobbit/shared/account-export` (Zod, `format: 'gobbit-account-export'`, `version: 1`). The format is documented in [contracts/export-format.md](contracts/export-format.md) and, at close-out, `docs/design/privacy.md`. The service reads only through repository queries scoped to the user. The response is parsed with the schema before it is sent, so a field that is not in the allow-list cannot leak (FR-003). The web saves it with the `downloadEventIcs` pattern (Blob, `<a download>`), as `gobbit-export-YYYY-MM-DD.json`.
  - **Cards**: every live (not soft-deleted) card the person created that they can still see: in decks where they are a live member or owner, filtered by `visibleCategoriesWhere(role)` and `itemRevealedWhere()`. This includes proposals they made. The personal deck is included in full, with categories and sources.
  - **Images**: each `publicId` becomes a delivery URL through the helper public pages already use. Images are linked, never embedded.
  - **No other person**: no creator, inviter or reviewer names. Invites they sent list deck, role, state and dates, with no address. Devices, tokens, push subscriptions and Google identities are descriptions only.
  - **Limit**: `EXPORT_PER_HOUR` (2, code constant) through `rateLimits` (fixed one-hour window, the only one it has) with key `rateKeys.exportUser`. Over the limit: `429 /problems/rate-limited`, `me.export · refused · limited`.
- **Rationale**: a family account is a few hundred cards, well inside SC-001 for a single request. A schema-checked allow-list is the reviewable guard FR-003 needs.
- **Alternatives considered**:
  - An async job that stores the file and mails a link: rejected. Not needed at this size, and it adds a stored copy of the person's data.
  - A ZIP with images: rejected by the spec (Assumptions).
  - `Content-Disposition` on the API: rejected. The web names the file itself.

## D580 — Classification is a registry in code; a test fails on any unclassified column

- **Decision**: `apps/api/src/privacy/personal-data.ts` exports `PERSONAL_DATA: Record<table, { fate: 'export' | 'erase' | 'unlink' | 'expires' | 'none', columns?: …, reason: string }>` covering **every table** in the public schema, `none` included with a reason. `personal-data.int.test.ts` reads `information_schema.tables`. A table missing from the registry fails, and so does a registry entry with no table. For tables marked `erase`/`unlink`, it also checks that every FK to `users` or `accounts` has the ON DELETE rule the registry claims. This catches FK-less columns such as `magic_links.email`/`requested_ip`, `rate_limit_counters.key` (pruned hourly: `expires`) and `notification_deliveries.target`, because the check is per table, not per FK (advisor).
- **SC-004 test**: `account-erasure.int.test.ts` builds a fully populated person, closes the account, runs erasure with an injected clock, then scans every `text`, `varchar`, `jsonb` and `text[]` column of every table. It looks for the address, names, username and the user's UUID, with an explicit allow-list (none expected, because erasure clears `ingest_jobs.raw` and the user's rate-limit keys). The cases to watch are `profile_events` (field names only), `deck_invites` in every state, an email-in share's `ingest_jobs.raw`, and `rate_limit_counters.key`.
- **Rationale**: FR-014 asks for a failing test, not a document, and a per-table registry cannot be forgotten when a table is added.

## D581 — Analytics, logs and backups

- **Decision**: FR-011 is met by erasure. Umami holds the raw `users.id` (`analytics.ts:64`), and after erasure no row anywhere maps that id to a person: the user row is gone and every FK is null. No Umami API call is made. Logs hold ids and keyed hashes only (ADR-060) and rotate. Backups rotate. The rotation periods go into E7a's privacy notice (FR-015). `docs/design/privacy.md` states both.
- **Alternatives considered**: deleting the Umami session through its API. Rejected: it would add a credential and a third-party call for data that no longer leads anywhere.

## D582 — Deliberate confirmation is a confirm sheet with the safe action focused

- **Decision**: delete and hand-over each end in a `Sheet` (copying `DiscardChangesDialog`). It restates what happens and has two actions: "Keep my account" / "Cancel" (focused, `initialFocus`) and a `variant="danger"` button. The delete sheet's button reads "Delete my account". A single tap on the screen's button only opens the sheet, so the action takes two deliberate steps, and Enter or Escape on the sheet does the safe thing.
- **Alternatives considered**:
  - Typing a phrase: rejected. It is a heavier pattern the app does not have (constitution X), and two steps already satisfy the spec.
  - Re-authentication by mail: rejected. Sessions are the only credential (spec Assumptions).

## D583 — E2E tier: smoke for the deletion journey, full for the rest

- **Decision**: `@smoke`: export a person, delete the account, then check:
  - a co-member sees their card with "Member";
  - signing in with the address sends no mail to the closed account (the mailbox receives none);
  - the old session is signed out.

  `@full`: undo from the closing mail; hand-over by an owner; heir chosen on the delete screen (a co-owner, and a reader on a deck with no co-owner); the "I understand" gate; undo restores co-ownership and an offline solo deck; waiting deck assigned by an admin (the e2e stack sets `PLATFORM_ADMINS` in its Compose overlay, as 058 set `GOOGLE_*`); the admin refusal; offline buttons disabled.
- **Rationale**: deletion ends sessions and changes what sign-in does, which is a critical journey, and a regression destroys data. The variants are secondary paths. Erasure needs days to pass, so it is tested at integration tier with an injected clock, not in e2e.

## D584 — Limits are code constants; no env vars

- **Decision**: the undo window is a code constant, `ACCOUNT_UNDO_DAYS = 7` in `@gobbit/shared/limits.ts` (maintainer, 2026-12-06; FR-020 amended to match). `EXPORT_PER_HOUR = 2` is a code constant as well (maintainer, 2026-12-06; FR-004 amended). The feature adds no env var.
- **Not an env var**: the waiting-deck alert threshold. It is a monitoring rule over `deck.owner_waiting · still` with `waitingDays`, changed in the monitoring config without a code change (constitution VIII).
