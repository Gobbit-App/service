# Research: One registration flow, invites ride along (055)

Decisions D503–D520 (reserved in `specs/README.md`). D503, D504, D512, D518 and D520 become ADR-088.

## D503 — Only an unregistered address gets a new table; existing accounts keep the pending membership

- **Decision**: a mail invite to an address with no account writes a `deck_invites` row (deck, address, role, inviter, typed-address flag, expiry) and no user. An invite to an existing account (by address or username) stays a pending `memberships` row, as today.
- **Rationale**:
  - A pending membership grants nothing today. Every read that gives access or lists a member filters on `accepted_at` (`authorize.ts:22`, `decks.repo.ts` list, `profile.repo.ts` `sharesDeckWith`, `reminders.repo.ts` writers). Only the members list, the invite and re-invite paths, and accept read pending rows.
  - What is wrong today is the account created at invite time (`memberships.service invite()` → `register('deck_invite')`). It is not the pending row. So only the not-yet-a-person case needs a new home.
  - Clarification 3 leaves existing data alone, and existing pending memberships stay what they are.
- **Alternatives considered**:
  - **All mail invites in one `deck_invites` table**, with no new pending memberships. It needs a data migration of every pending membership, repointed magic links, a lossy down file and rewired accept, role and members-list paths for registered people. It also contradicts "leave them". Rejected (constitution IX).
  - **A placeholder user row with no account.** That is still an account-shaped row before registration (FR-001). Rejected.

## D504 — Registration converts the address's waiting invites inside `register()`

- **Decision**: `users.service.register()` runs one step in its transaction, after creating the user:
  - Every open `deck_invites` row for the address on a live deck (`decks.deleted_at is null`; decks are soft-deleted, so the FK cascade never fires) becomes a pending membership. It keeps the role, inviter, typed-address flag, `invited_at` and `expires_at`.
  - The invite row records `membership_id` and `converted_at`, and its unused links get the same `membership_id` (D520).
  - Where the person is already a member of that deck, no membership is inserted (`on conflict do nothing` on `memberships_deck_user_active_uq`), and the invite is closed with `membership_id` null.
- **Rationale**:
  - The step sits in the one place every account is created (D222), so every door (deck invite mail, link invite, waitlist invite, sign-in link, open sign-in) gets FR-008 and FR-009 for free.
  - Accepting then reuses the existing `memberships.accept`. The deck-invite door accepts the membership its own invite became. A sign-in link accepts none (FR-007).
  - One account per address is already guaranteed by the unique email on `users`. Two mails opened in either order resolve to "the second finds an existing user and a pending membership".
- **Alternatives considered**: convert lazily when a mail is opened. Rejected: the people list and FR-008 would need to read two sources forever, and FR-007's sign-in link would leave invites in limbo.

## D505 — Opening a deck-invite mail is the registration

- **Decision**: the invite mail for an unregistered address carries a magic link with `purpose = 'invite'` and `deck_invite_id`. On the callback, inside `consume()`'s transaction:
  1. Take the address lock, then lock the `deck_invites` row.
     - The address lock is `pg_advisory_xact_lock(hashtext('register:' || email))`.
     - Every door that can register takes it before any invite or entry row: this one, the waitlist door (D510), the sign-in door (D512) and 052's link door. `register()` takes it too, which is re-entrant within the transaction.
     - Two mails for one new address, on two decks, opened at once, therefore queue on the address. Neither can hold an invite row the other's conversion needs, so there is no deadlock.
  2. Refuse when it is cancelled, past `expires_at`, its deck is deleted (decks have no archive state), or its inviter can no longer invite (D518).
  3. A converted invite's unused links carry its `membership_id` (D520), so they take the membership door instead. A `deck_invite_id`-only link to a converted invite is refused `invite_gone`.
  4. Otherwise find the user by address, or `register(email, 'deck_invite', { actorId: invited_by })`. Then run the conversion (D504) for the address whether the user was found or created, so this invite becomes a pending membership either way.
     - An owner's `invite()` checks for an account without the address lock. If the person registers through another door at the same moment, the row is written after that conversion ran and stays open for an existing account. Converting on every open heals that race at the point of use. The conversion is one indexed statement and does nothing when no open row is left.
     - The invite paths don't take the address lock instead: the cohort already holds entry row locks, so taking the address lock after them would reverse the callback's order and risk a deadlock.
  5. Accept that membership with the existing `memberships.accept`, then land on `/d/{slug}`.
  
  Refusing creates nothing.
  - "Replaced" is told apart from "expired" by the link: an expired link on a live invite whose `invited_at` is after the link's `created_at` is `replaced`.
  - With registration waitlist-only, the failure page offers the waitlist (the existing `closed` copy pattern).
- **Rationale**: it mirrors 052's `accept()` (lock, check, lazy register, accept in one transaction), and opening the mail is the address check (spec Assumptions).
- **Alternatives considered**: a second confirmation mail. Rejected by the spec.

## D506 — Existing-account invites expire: `memberships.expires_at`

- **Decision**: add a nullable `memberships.expires_at` column.
  - Invite and re-invite set it to `now + MEMBER_INVITE_TTL_DAYS`. A converted invite keeps its own expiry (D507).
  - Accept refuses past it (`expired`). The magic link's `expires_at` equals the invite's.
  - Migration 0032 sets it to `now() + 30 days` on every pending, live membership (spec Assumptions: counted from the release). It stays null on accepted rows.
- **Rationale**: one column, no sweep (D474 pattern). `authorize()` already ignores pending rows, so expiry only changes accept and the members list.
- **Alternatives considered**:
  - Derive expiry from `invited_at` plus the TTL. Rejected: legacy invites would lapse on deploy, and a later TTL change would move expiries that were already sent.

## D507 — A converted invite keeps its original expiry

- **Decision**: when someone registers through another door, their other waiting deck invites keep the `expires_at` they had. They are not reset to the existing-account TTL.
- **Rationale**: the inviter promised that window. If the person comes back after it, the owner invites again (FR-012).
- **Alternatives considered**: extend to the existing-account TTL on conversion. Rejected: it adds a rule and hides a stale invite from the owner.

## D508 — Two TTL settings

- **Decision**:
  - `INVITE_TTL_DAYS` (existing, default 7) is the expiry of invites to unregistered addresses.
  - New `MEMBER_INVITE_TTL_DAYS` (default 30, `@gobbit/shared` limits) is the expiry of invites to existing accounts (clarification 2).
  - A waitlist invite's deck invite uses `WAITLIST_INVITE_TTL_DAYS`, so the deck and the registration expire together.
- **Rationale**: a stranger's mail goes stale fast. Someone who already uses Gobbit may not open the app for weeks.

## D509 — Members list and cancel

- **Decision**:
  - `GET /decks/{id}/members` adds the deck's live, unconverted `deck_invites` as pending rows.
  - `memberSchema` changes:
    - `userId` becomes nullable (null for an address invite);
    - new nullable `inviteId`;
    - new `expired` boolean (from `expires_at` on either source).
  - The address is shown only to the inviter, as for typed-address pending rows today (D461, D462). An address-invite row carries no initials, username or photo (`initials: ''`): all of them would come from the address, and every role can list members.
  - New `DELETE /decks/{id}/invites/{inviteId}` cancels an address invite: it sets `cancelled_at`/`cancelled_by` and expires its unused magic links. Owners only, like removing a pending member.
  - Inviting again goes through the existing `POST /decks/{id}/invites`, which re-invites (D37) whichever row exists.
  - `inviteResponseSchema` becomes `{ member: memberSchema }`, the pending row as the list shows it. The web only invalidates the list on success.
- **Rationale**: one list, one form. Cancelling a pending membership keeps `DELETE /decks/{id}/members/{userId}`.
- **Alternatives considered**: a separate invites list and screen. Rejected: FR-012 says "as today".

## D510 — A waitlist invite registers on opening, and its deck rides as a deck invite

- **Decision**: the waitlist invite no longer calls `register()`.
  - `waitlist_entries` gains:
    - `invite_expires_at` (now + `WAITLIST_INVITE_TTL_DAYS`);
    - `deck_invite_id` (FK `deck_invites`, set null);
    - `invite_mailed_at`;
    - `registered_at`.
  - An attached deck and role are written as a `deck_invites` row with `invited_by` = the admin, only for an address with no account that is not a platform admin's (D519).
  - **Collision with an owner's invite** (same deck and address). Nothing is overwritten and the cohort transaction never aborts.
    - **Ride-along first, owner second**: when the address already has an open `deck_invites` row, a pending or accepted membership on that deck, the ride-along inserts nothing (`on conflict do nothing`). The entry is invited without a deck. `waitlist.admin` records `deck_skipped · already_invited | already_member`. The person still gets the owner's invite, and the waitlist mail lands on the personal deck.
    - The invite answer carries `deckSkipped` (`already_invited` | `already_member`, or a count for a cohort), so the admin sees that no deck was attached.
    - **Owner re-invites over a ride-along row**: the D37 re-invite updates that row (role, `invited_by` = owner, `expires_at` = `INVITE_TTL_DAYS`) and detaches it from the entry (`deck_invite_id` null, D519). The owner's mail carries the owner's role; the waitlist mail lands on the personal deck. Whichever is opened first registers, and the owner's mail accepts the deck.
  - The mail's magic link has `purpose = 'sign_in'` and `waitlist_entry_id`.
  - On the callback:
    1. Take the address lock (D505), then lock the entry.
    2. Refuse when it is not invited, is past `invite_expires_at`, or its admin can no longer invite (D518).
    3. Register with `register(email, 'waitlist_invite', { actorId: invited_by })`. Conversion (D504) turns the attached deck invite into a pending membership.
    4. Accept that membership if it is still live and the deck is not deleted, and land on the deck. Otherwise land on the personal deck.
  - Resend renews `invite_expires_at` and the deck invite's `expires_at`, keeping deck and role (FR-018). It also expires the entry's older unused links, so only the newest mail works.
    - The deck invite is renewed only while it is open. A row the owner cancelled stays cancelled, and the admin row shows the deck only while its invite is open, so a cancelled deck never looks attached.
- **Rationale**: one mechanism for the deck (D504/D505) whichever door brings the person in. FR-007's sign-in link leaves the waitlist's deck pending too, for free.
- **Alternatives considered**: `deck_id` and `role` columns on the entry, joined at registration. Rejected: it is a second "pending deck" representation, and it would need its own conversion, expiry and people-list handling.

## D511 — "Registered" is a timestamp on an invited entry, not a new status

- **Decision**: register()'s existing D477 step also sets `registered_at` on that address's invited entry, through any door (FR-019). The status stays `invited`.
  - The admin list's counts gain `registered`: invited with `registered_at`.
  - The row shows "Registered" instead of the invite age, and offers no resend.
- **Rationale**: `waitlist_status` is a pgEnum. A new value needs `ALTER TYPE … ADD VALUE` plus changes to every CHECK and tab. The count and label are what FR-019 asks for.
- **Alternatives considered**: status `registered`. Rejected, as above.

## D512 — A sign-in link through a waiting invite: the newest invite is the door, nothing is accepted

- **Decision**:
  - In `requestMagicLink`, an unknown address that has a live `deck_invites` row or an unexpired invited waitlist entry gets a sign-in link in any registration mode. The `auth.magic_link` event records `via: deck_invite | waitlist_invite`.
  - In the callback's `signInUser`, an unknown address takes the address lock (D505) and finds its newest waiting invite. It then calls `register(email, reason, { actorId: inviter })`. Conversion makes every deck invite pending (FR-008).
    - The candidates are open `deck_invites` rows on live decks whose inviter is still an owner and that no unexpired invited waitlist entry points to, plus unexpired invited waitlist entries whose admin is still a platform admin (D518). A ride-along row outlives its expired entry (an owner re-invite renews it), so it becomes a door of its own.
    - A ride-along row counts as its waitlist entry, so the door is `waitlist_invite` by the admin, never `deck_invite` by the admin.
  - Nothing is accepted and the person lands on the personal deck (clarification 4).
  - With no waiting invite, today's path applies (`open_sign_in`, or `closed`).
- **Rationale**: FR-007 with no new link type. The door is decided when the account is created, where the record is written.

## D513 — `link_invite` registration reason

- **Decision**:
  - Migration 0033 adds `link_invite` to `registration_reason`, alone in its migration, because a new enum value can't be used in the transaction that adds it.
  - 052's `inviteLinkUser()` records it from then on. Past link registrations stay `deck_invite`, with no backfill (clarification 3).
- **Rationale**: FR-006 names the link invite as its own door.

## D514 — Cohort invite: one request, row locks, mail after commit

- **Decision**: `POST /admin/waitlist/cohorts { kind, size, deckId?, role? }`.
  - One transaction:
    1. Check the deck is live and communal and the role is reader or editor (D519).
    2. Select the oldest confirmed entries of the kind with `FOR UPDATE SKIP LOCKED LIMIT min(size, WAITLIST_COHORT_MAX)`.
    3. Run the single-entry invite step (D510) for each.
  - After commit, mail each in turn and set `invite_mailed_at` on success. A failure is logged (`waitlist.mail`) and leaves the entry invited and resendable (FR-017).
  - Answer: `{ requested, invited, mailFailed, entries }`.
  - The preview is computed in the browser as `min(size, cohortMax, counts.confirmed)`. The admin list already counts by kind, so its response only gains `cohortMax`.
  - `WAITLIST_COHORT_MAX` defaults to 30, under the daily mail cap noted in go-list L4.
- **Rationale**:
  - `SKIP LOCKED` means a concurrent cohort takes only entries still confirmed.
  - The single-entry step is reused, so a cohort is a loop, not a second path.
  - The preview needs no endpoint.
- **Alternatives considered**:
  - A pg-boss job for the mails. Rejected for 30 mails; listed as the upgrade under Risks.
  - A `dryRun` preview endpoint. Rejected: the counts are already on screen.

## D515 — Admin deck picker: `GET /admin/decks`

- **Decision**: a platform-admin-only list of live communal decks, `{ id, name, slug }` sorted by name. It is used by the cohort form and the row invite.
- **Rationale**: no admin deck list exists. A typed slug fails silently on a typo.

## D516 — Expiry is derived, refused when met, counted by SQL

- **Decision**: no sweep.
  - `deck_invites.expires_at`, `memberships.expires_at` and `waitlist_entries.invite_expires_at` decide.
  - Opening an expired invite records the refusal (`deck_invite.open` refused · expired; `waitlist.registered` refused · expired).
  - The number expired unopened is a runbook query (D474 pattern).
  - Unlike 052's links, a re-invite or resend renews an expired row in place, which would erase it from that count. So the re-invite and resend events carry `wasExpired: true` (`deck_invite.send` resent, `waitlist.admin` resent).
  - Expired unopened = open rows past `expires_at` + resent events with `wasExpired`.
- **Rationale**: there is nothing to do at expiry. Nothing exists to delete.

## D517 — Three PRs

- **Decision**:
  - (1) deck invites: D503–D509, D512, D513, D516, D518, D520;
  - (2) the waitlist registers on opening, and a deck rides on a single invite: D510, D511, D515, D519 (D518 for the waitlist door);
  - (3) cohorts: D514.
  
  Each PR ships green and deployable on its own.
- **Rationale**: the standing rule of small PRs per stream.

## D518 — An invite lives only while its inviter can still invite

- **Decision**: 052's D473 rule for link invites now covers every invite.
  - A deck invite, by address or to an existing account, and a converted invite's links work only while the inviter is a live user (`users.findById` excludes deleted accounts) who still resolves to `owner` on the deck. One helper, `inviterStillOwner(inviterId, deck)`, is extracted from `stillValid` in `invite-links.service.ts` and serves 052 and 055 alike.
  - A waitlist invite works only while the entry's `invited_by` is a live user who is still a platform admin (`platformAdmins.is`). Its ride-along takes its authority from the entry, not from `inviterStillOwner` (an admin need not own the deck): a ride-along row is always the admin's (an owner's re-invite detaches it, D519), and the waitlist mail is a `sign_in` link that D520 never re-points. A resend makes the resending admin the entry's inviter.
  - Otherwise the open is refused (`invite_gone` on the page, `inviter_gone` in the event) and nothing is created.
  - D512 applies the same checks to its candidates, so a dead invite never lets an unknown address register. Conversion does not check the inviter: such a pending membership is refused when opened, and owners see and can cancel it.
- **Consequences**:
  - A pending membership with `invited_by` null (an inviter hard-deleted later, or an older row) stops working. The backfill expires it within `MEMBER_INVITE_TTL_DAYS` anyway.
  - Rotating `PLATFORM_ADMINS` voids the outgoing admin's open waitlist invites until another admin resends them.
- **Rationale**: an invite is the inviter's authority, delegated. Once that authority is gone, the delegation is too. SC-004 then always names a live inviter at registration. Decided by the user after `/speckit-analyze`.
- **Alternatives considered**: invites outlive their inviter (the spec's former assumption). Rejected: a deleted or demoted owner could still bring people in.

## D519 — A ride-along deck: reader or editor, an address with no account, never an admin's

- **Decision**: amends D510 and FR-014.
  - The role is `reader` or `editor`. A maintainer could change the deck, delete and publish cards and read the activity log with no owner's say, so maintainer and owner are refused (`invite_role`).
  - The deck rides only to an address with no account. An existing account gets the waitlist mail without it (`deckSkipped: account_exists`); only an owner adds an existing account to a deck. `linked_existing` is gone.
  - The deck never rides to a platform admin's address (`deckSkipped: admin_address`, warn), so no admin can seat themselves or another admin on a deck.
  - Owners see the ride-along in the members list as a pending invite from the admin, and can cancel it. An owner's re-invite of it makes it the owner's invite, with the owner's role, and detaches it from the entry. A ride-along therefore always carries the admin's reader or editor role.
  - The waitlist door accepts exactly the entry's ride-along: `deck_invites.membership_id` of `entry.deck_invite_id`.
- **What no longer works**: an admin can't use the waitlist screen to put someone who already has an account into a deck. Almost no entry reaches this: an account holder can't join the waitlist (`waitlist.join` answers `existing_user`), and registering through another door releases the entry (D477). Legacy invited entries, whose accounts were made at invite time, have no deck and keep their plain resend.
- **Rationale**: least privilege, and one door per ride-along, so the waitlist callback never guesses which membership to accept.
- **Alternatives considered**: keep `linked_existing` and store the membership on the entry. Rejected: it grants an existing account access with no owner, through a second door, for a near-empty case.

## D520 — Conversion re-points an invite's links to its membership

- **Decision**: the conversion step (D504) sets `magic_links.membership_id` to the new membership on the converted invite's unused links. The callback reads `membership_id` when set, else `deck_invite_id`.
  - From then on, the existing membership door decides: removed (`invite_gone`), expired (`expired`), deck deleted, inviter gone (D518).
  - A re-invite or cancel of that membership expires those links through the existing `expireUnusedForMembership`, so only the newest mail works after conversion too.
- **Rationale**: one door per state. The old "already converted → accept its `membership_id`" branch would have needed its own removal and expiry checks, and older mails would have outlived a re-invite.
- **Alternatives considered**: keep reading `deck_invite_id` and re-check the membership. Rejected for the reasons above.
