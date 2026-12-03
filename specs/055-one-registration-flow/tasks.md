---

description: "Tasks for 055 one registration flow"
---

# Tasks: One registration flow, invites ride along

**Input**: Design documents from `/specs/055-one-registration-flow/`

**Prerequisites**: plan.md, spec.md, research.md (D503–D533), data-model.md, contracts/deck-invites.md, contracts/waitlist-admin.md, quickstart.md

**Tests**: REQUIRED (constitution V). Every row of plan.md § Invariant → test traceability maps to a test task (see Traceability check).

**Organization**: Tasks are grouped by user story. The plan ships three PRs (D517), and every task names its PR:

- **PR 1**, deck invites: Phases 1–3, plus Phase 5's link door (T057–T059);
- **PR 2**, the waitlist registers on opening, with a deck on a single invite: Phase 4a;
- **PR 3**, cohorts: Phase 4b.

Each PR ships green and deployable on its own.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2, US3 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]`. Plan's E2E tier: smoke for PR 1, full for PRs 2–3 and the FR-007 case.
- UI tasks name their sibling from the plan's "UI reference" and end with the screenshot requirement (constitution X).
- Address lock means `pg_advisory_xact_lock(hashtext('register:' || email))` on the lowercased address (D505). Every registering door takes it before any invite, membership or entry row lock.

---

## Phase 1: Setup (PR 1)

**Purpose**: Shared constants, env and DTOs

- [X] T001 [P] Limit `MEMBER_INVITE_TTL_DAYS_DEFAULT = 30` in packages/shared/src/limits.ts. Env `MEMBER_INVITE_TTL_DAYS: positiveInt(MEMBER_INVITE_TTL_DAYS_DEFAULT)` in apps/api/src/env.ts. Add it to the README.md env table, the infra/docker-compose.yml `x-api-env` block, and a CHANGELOG.md entry (optional, not Action required; mention that pending invites already sent now show "expires in 30 days", plan Risks)
- [X] T002 Add `'link_invite'` to `registrationReasons` in packages/shared/src/auth/registration.ts, after `'deck_invite'`. The pgEnum in packages/db/src/schema/common.ts follows it. Update packages/db/src/schema/enums.test.ts if it pins the list. Do this only after T006 has generated 0032, so the enum change lands alone in 0033 (D513)
- [X] T003 [P] [unit] packages/shared/src/schemas/membership.ts per contracts/deck-invites.md § `GET /decks/{id}/members`:
  - `memberSchema.userId` becomes `string | null` (null for an address invite);
  - new `inviteId: string | null`, set only on address-invite rows;
  - new `expired: boolean` (a pending row past its `expires_at`; false on accepted rows);
  - `inviteResponseSchema` becomes `{ member: memberSchema }`.
  
  Tests in packages/shared/src/schemas/membership.test.ts.

---

## Phase 2: Foundational (PR 1, blocks every story)

**Purpose**: Schema, migrations, the deck-invites repository and conversion inside `register()`

- [X] T004 Drizzle table `deckInvites` in packages/db/src/schema/deck-invites.ts, exported from packages/db/src/schema/index.ts. Columns exactly as data-model.md § `deck_invites`:
  - `id` uuid PK;
  - `deck_id` uuid FK `decks` on delete cascade;
  - `email` text not null, "lowercased, as `users.email`";
  - `role` `member_role` not null, "any role, owner included, as mail invites today";
  - `invited_by` uuid FK `users` on delete set null;
  - `invited_by_email` boolean not null default false;
  - `invited_at` tstz not null default now(), "reset on re-invite";
  - `expires_at` tstz not null;
  - `converted_at` tstz;
  - `membership_id` uuid FK `memberships` on delete set null;
  - `cancelled_at` tstz;
  - `cancelled_by` uuid FK `users` on delete set null;
  - auto `created_at`/`updated_at`.
  
  Constraints:
  - unique `deck_invites_deck_email_live_uq` on `(deck_id, email)` where `converted_at is null and cancelled_at is null`;
  - index on `email` where `converted_at is null and cancelled_at is null`;
  - CHECK `deck_invites_email_lower`: `email = lower(email)`;
  - CHECK `deck_invites_closed_once`: `converted_at is null or cancelled_at is null`.
- [X] T005 Schema changes:
  - in packages/db/src/schema/memberships.ts, `expiresAt` (`expires_at` tstz nullable, with no CHECK tying it to `accepted_at`);
  - in packages/db/src/schema/magic-links.ts, `deckInviteId` (`deck_invite_id` uuid FK `deck_invites` on delete cascade) and CHECK `magic_links_deck_invite_invite`: `deck_invite_id is null or purpose = 'invite'`.
- [X] T006 `pnpm db:generate` → packages/db/migrations/0032_deck_invites.sql. Check it includes the auto-timestamp trigger like other tables. Append the backfill `update memberships set expires_at = now() + interval '30 days' where accepted_at is null and deleted_at is null`. Hand-write packages/db/migrations/down/0032_deck_invites.down.sql: drop `magic_links.deck_invite_id`, then `memberships.expires_at`, then the table
- [X] T007 After T002, `pnpm db:generate` → packages/db/migrations/0033_link_invite_reason.sql, alone in its migration (D513, as 0016_import_channel): `ALTER TYPE registration_reason ADD VALUE 'link_invite'`. Check that 0032 does not contain the statement. The hand-written down file packages/db/migrations/down/0033_link_invite_reason.down.sql maps `link_invite` users to `deck_invite` and recreates the type without the value. It is documented as lossy in a one-line comment
- [X] T008 [P] [int] Migrations and constraints in packages/db/test/deck-invites.int.test.ts:
  - 0032 and 0033 round-trip up, down and up;
  - an upper-case email is refused;
  - converted plus cancelled is refused;
  - a second live row for the same (deck, email) is refused, while a new row after the first is converted or cancelled is allowed;
  - `deck_invite_id` on a `sign_in` link is refused;
  - hard-deleting the deck row cascades the invite and its links (the app soft-deletes decks; T010's queries handle that);
  - the backfill sets `expires_at` on pending live memberships only (null on accepted and deleted ones);
  - after 0033's down, a `link_invite` user reads `deck_invite`.
- [X] T009 [P] Decision-event recorder in apps/api/src/services/deck-invites.events.ts, following apps/api/src/services/invite-links.events.ts. Event names, outcomes and reasons, all with `requestId`:

  | Event | Outcomes · reasons | Fields |
  |-------|--------------------|--------|
  | `deck_invite.send` | sent, resent · `address` \| `account`; refused · `already_member`, `own_address`, `personal_deck` | deckId, inviteId or membershipId, actorId, role, emailHash; `wasExpired` on resent |
  | `deck_invite.cancel` | cancelled | deckId, inviteId or membershipId, actorId |
  | `deck_invite.open` | accepted (`registered: bool`); refused · `expired`, `replaced`, `cancelled`, `deck_gone`, `inviter_gone` | deckId, inviteId or membershipId, userId when accepted |
  | `deck_invite.convert` | converted, skipped · `already_member`, `deck_gone` | userId, inviteId, membershipId |

  Fields are ids and keyed hashes only, never an address or token.
- [X] T010 Repository apps/api/src/repositories/deck-invites.repo.ts:
  - `upsert(tx, { deckId, email, role, invitedBy, invitedByEmail, expiresAt })` inserts, or on the live unique index updates role, `invited_by`, `invited_by_email`, `invited_at` and `expires_at`. It returns the row and `wasExpired`.
  - `insertIfAbsent(tx, …)`, the ride-along insert with `on conflict do nothing`, used in PR 2.
  - `findById` and `lockById(tx, id)` (`FOR UPDATE`).
  - `cancel(tx, { deckId, inviteId, actorId })`, open rows only; it returns null otherwise.
  - `convertForAddress(tx, { email, userId, now })`. For every open row of the address on a live deck (join `decks`, `deleted_at is null`; rows on deleted decks are returned as `skipped · deck_gone` and stay open) it inserts a pending membership that keeps role, `invited_by`, `invited_by_email`, `invited_at` and `expires_at` (`on conflict do nothing` on `memberships_deck_user_active_uq`), then sets `converted_at` and `membership_id`, or null when already a member. It sets `membership_id` on each converted row's unused `purpose = 'invite'` magic links (D533); the waitlist mail is a `sign_in` link and is never touched. It returns the converted rows with their outcome.
  - `listForDeck(deckId)`, open rows ordered by `invited_at`.
  - `waitingFor(email, now)`, the open unexpired rows on live decks, newest `invited_at` first. D512 takes the first whose inviter is still an owner (D531).
  
  Wire it in apps/api/src/services/index.ts and apps/api/src/services/admin-wiring.ts where the users and memberships services are built.
- [X] T011 [P] `lockAddress(tx, email)` in apps/api/src/repositories/users.repo.ts runs the address lock.
- [X] T012 [P] [unit] `register()` in apps/api/src/services/users.service.test.ts:
  - It takes the address lock before `createWithAccount`.
  - A created user runs `convertForAddress` once and records one `deck_invite.convert` event per row, `converted` or `skipped · already_member`. An existing user converts nothing in `register()`.
  - `link_invite` is accepted in waitlist mode and `open_sign_in` is still refused.
  - The D477 waitlist removal still applies for every reason except `waitlist_invite`.
- [X] T013 `register()` in apps/api/src/services/users.service.ts takes the address lock (`lockAddress`), then creates as today. After creating the user, in the same transaction, it runs `deckInvites.convertForAddress` and records `deck_invite.convert` (D504). `link_invite` joins `deck_invite` and `waitlist_invite` as reasons allowed in waitlist mode.

**Checkpoint**: The schema is in. Registering through any existing door converts waiting address invites.

---

## Phase 3: User Story 1 - A new person invited to a deck by mail registers through the invite (Priority: P1) 🎯 MVP (PR 1)

**Goal**: Inviting an unregistered address creates only an invite. Opening the mail registers the person and accepts the membership in one step. Invites to existing accounts expire on their own TTL. A sign-in link through a waiting invite registers the account and accepts nothing.

**Independent Test**: quickstart.md steps 1–7.

### Tests for User Story 1

- [X] T014 [P] [US1] [int] Callback door in apps/api/test/deck-invites.int.test.ts (new), in waitlist mode unless stated:
  - Inviting a new address leaves 0 `users` rows for it (FR-001) and writes one `deck_invites` row and one `invite` link with `deck_invite_id`.
  - Opening the mail gives:
    - one user, `registered_via = 'deck_invite'` and `registered_by` = the inviter;
    - a personal deck;
    - an accepted membership with the invited role;
    - a 302 to `/d/{slug}` (FR-003, FR-004).
  - Expired (`expires_at` in the past) answers the failure page `expired` with no user. Cancelled answers `invite_gone` with no user. Deck deleted answers `invite_gone` with no user (FR-013).
  - After a re-invite, the older mail answers `replaced` and creates nothing. The newest mail works.
  - Two decks for one new address, opened in both orders, give one user who is a member of both (FR-009).
  - Two decks' mails for one new address opened concurrently give one user, both memberships, and no deadlock (address lock, D505).
  - Race heal: create the user directly, then open the address-invite mail. It converts, accepts and lands on the deck.
  - A second invite to the same (deck, address) updates the same row (live unique index).
  - Opening one invite leaves the address's other deck invites pending, not accepted (FR-008).
  - Soft-deleted deck (`decks.service.remove`): opening its invite answers `invite_gone` with no user. Registering through another door leaves it unconverted (`deck_invite.convert` skipped · `deck_gone`) and makes no pending membership.
  - Inviter gone (D531): soft-delete the inviter's user, or demote them to maintainer, then open the mail. It answers `invite_gone`, creates no user, and records `deck_invite.open` refused · `inviter_gone`.
  - Re-point (D533): register the address through deck A's mail; deck B's unused link now carries B's `membership_id`. Then each of these, on its own fixture:
    - remove B's pending membership and open B's mail: `invite_gone`;
    - re-invite on B and open the old B mail: `replaced`, and the new mail works;
    - move B's `expires_at` into the past and open the mail: `expired`.
  - `deck_invite.open` records accepted with `registered: true` on a first open and `registered: false` for an existing account. It records refused with `expired`, `replaced`, `cancelled` and `deck_gone` in the matching cases, never with an address or token.
- [X] T015 [P] [US1] [int] Owner routes in apps/api/test/invites.int.test.ts:
  - `POST /decks/{id}/invites` answers 201 `{ member }` for both kinds.
  - The members list returns address-invite rows after pending memberships, ordered by `invited_at`. Each row has `userId` null, `inviteId` set, `displayName` "Member", and `acceptedAt` null.
  - `email` appears only for the inviter when `invited_by_email` is set, and never for a co-owner.
  - A reader listing members gets each address-invite row with `initials: ''`, `username` and `photo` null, `displayName` "Member" and no `email`, and the response body contains neither the address nor its local part.
  - `expired` is true past `expires_at` (FR-012).
  - Re-inviting an expired row makes it waiting again.
  - `DELETE /decks/{id}/invites/{inviteId}` answers 204, sets `cancelled_by`, and expires the invite's unused links.
  - The delete answers the same 404 for an unknown invite, another deck's invite, a converted invite and a cancelled one. A non-owner gets 403.
  - A cancel records `deck_invite.cancel` with deckId, inviteId and actorId.
  - Own address, already a member, and personal deck refusals are unchanged.
- [X] T016 [P] [US1] [int] Existing-account TTL in apps/api/test/memberships.int.test.ts:
  - Invite and re-invite set `memberships.expires_at` to about now + `MEMBER_INVITE_TTL_DAYS`, and the link's `expires_at` equals it.
  - Opening after `expires_at` answers `expired` and the membership stays pending.
  - The members list shows `expired: true` (FR-011).
  - A username invite gets the same expiry.
  - Inviter gone (D531): with the inviter soft-deleted, or demoted from owner, opening answers `invite_gone` and the membership stays pending.
- [X] T017 [P] [US1] [int] FR-007 and FR-010 in apps/api/test/registration-gate.int.test.ts:
  - In waitlist mode, an unknown address with an open, unexpired deck invite asking `POST /auth/magic-link` gets a sign-in link, not the waitlist mail. The answer is identical to the waitlist answer.
  - Opening that sign-in link:
    - registers `deck_invite` with `registered_by` = the inviter of the newest waiting invite (D512);
    - lands on the personal deck;
    - leaves both deck invites as pending memberships, not accepted.
  - An address whose only invite expired or was cancelled, is on a soft-deleted deck, or comes from an inviter no longer an owner, gets the waitlist as today, and no user is created.
  - A deck invite registers in waitlist mode without waitlist approval (FR-010).
- [X] T018 [P] [US1] [unit] Send events and paths in apps/api/src/services/memberships.service.test.ts:
  - An address with no account calls `deckInvites.upsert` and never `register`.
  - An existing account gets `expiresAt`.
  - `deck_invite.send`: sent and resent with `wasExpired`; refused with `already_member`, `own_address` and `personal_deck`. No address appears in any event.
- [X] T019 [P] [US1] [unit] In apps/api/src/services/auth.service.test.ts:
  - `requestMagicLink` for an unknown address with a waiting deck invite records `auth.magic_link` with `via = deck_invite`.
  - Over the per-email or the per-IP limit, an unknown address with a waiting deck invite gets 429 and `auth.magic_link` refused · `per_email` / `per_ip`. No invite lookup runs, and no link or mail is made.
  - A waiting invite whose inviter is no longer an owner is not a candidate.
  - The expired-link classifier: an expired link whose invite or membership has `invited_at` after the link's `created_at` is `replaced`, otherwise `expired`.
- [X] T020 [P] [US1] [unit] Web tests:
  - `replaced` copy in apps/web/src/lib/auth-error-copy.test.ts.
  - In apps/web/src/deck-admin/MembersSection.test.tsx:
    - an expired pending row shows "Expired" in the meta line;
    - an address-invite row's Cancel confirms, then calls `DELETE …/invites/{inviteId}`;
    - a pending membership still uses Remove;
    - rows key by `userId ?? inviteId`;
    - no address shows unless `email` is set.
- [X] T021 [P] [US1] [e2e:smoke] In e2e/tests/smoke/members.spec.ts (`@smoke`), a fresh address with no account is invited by mail.
  - Happy path:
    - the owner's members list shows it pending;
    - opening the mail from the mailbox answers the consent question;
    - the person lands on the deck with the 053 welcome (FR-003, FR-005).
  - Negative path: a second fresh address is invited, then cancelled in Members. Opening its mail shows the "no longer valid" page.
- [X] T022 [P] [US1] [e2e:full] FR-007 case in e2e/tests/full/registration-gate.spec.ts (`@full`):
  - a fresh address is invited to a deck, then asks for a link at `/sign-in`;
  - a sign-in mail arrives, not the waitlist mail;
  - opening it lands on the personal deck;
  - the owner's members list still shows the invite pending.

### Implementation for User Story 1

- [X] T023 [US1] `invite()` in apps/api/src/services/memberships.service.ts, per contracts/deck-invites.md § `POST /decks/{id}/invites`:
  - It no longer calls `register()`.
  - An address with no account goes through `deckInvites.upsert`, with `expires_at = now + INVITE_TTL_DAYS`. It sends the invite mail with a magic link `purpose = 'invite'` and `deck_invite_id`. Older unused links of that invite expire (D37).
  - An existing account or username goes through `create`/`reinvite` with `expiresAt = now + MEMBER_INVITE_TTL_DAYS`, and the link's expiry equals it.
  - Record `deck_invite.send`.
  - Answer `{ member }`, the pending row as the list shows it.
  
  Add `expiresAt` to `create` and `reinvite` in apps/api/src/repositories/memberships.repo.ts. Store `deck_invite_id` and add `expireUnusedForDeckInvite` in apps/api/src/repositories/magic-links.repo.ts.
- [X] T024 [US1] Members list and cancel in apps/api/src/services/memberships.service.ts:
  - The list appends `deckInvites.listForDeck` rows as `memberSchema`. `userId` is null and `inviteId` is set. `displayName` is `MEMBER_NAME`. `email` goes to the inviter only when `invited_by_email` is set (D461, D462). `initials` is `''`, and `username` and `photo` are null: nothing derived from the address goes to anyone but the inviter.
  - `expired` is derived from `expires_at` on both sources.
  - `cancelInvite(actor, deckId, inviteId)` is for owners, with `member.remove`. It calls `deckInvites.cancel` and `expireUnusedForDeckInvite`, and records `deck_invite.cancel`. It answers a uniform 404.
- [X] T025 [US1] Add `DELETE /decks/{id}/invites/{inviteId}` with its OpenAPI definition (204, 403, 404) and the changed response schemas in apps/api/src/routes/members.ts.
- [X] T026 [US1] Callback doors in `consume()` in apps/api/src/services/auth.service.ts, per the contracts/deck-invites.md § `GET /auth/callback` table:
  - For `deck_invite_id`, follow D505 steps 1–5:
    1. Take the address lock, then `lockById`.
    2. Refuse when the invite is cancelled, its deck is deleted, or its inviter can no longer invite (`invite_gone`; event reason `inviter_gone`, D531), or when it is past `expires_at` (`expired`).
    3. Read the link again after taking the address lock, since a concurrent conversion may have re-pointed it. A converted invite's unused links already carry its `membership_id` (D533) and take the membership door. Refuse a `deck_invite_id`-only link to a converted invite with `invite_gone`.
    4. Otherwise find or `register(email,'deck_invite',{ actorId: invited_by })`. Then run `convertForAddress` on every open, whether the user was found or created.
    5. Accept the membership with `memberships.accept`, and set `next` to `/d/{slug}`.
  - Read `membership_id` when the link has one, else `deck_invite_id`. For `membership_id`, refuse a removed membership, a deleted deck or an inviter who can no longer invite with `invite_gone` (D531), and refuse past `memberships.expires_at` with `expired`.
  - Extract `inviterStillOwner(inviterId, deck)` from `stillValid` in apps/api/src/services/invite-links.service.ts into apps/api/src/access/inviter.ts: a live user (`users.findById`) who resolves to `owner`. `stillValid` uses it, unchanged in behaviour.
  - For an expired link, use the T019 `replaced` classifier.
  - Record `deck_invite.open`.
  - Add `replaced` to `CALLBACK_REASONS` in apps/api/src/services/auth.events.ts.
- [X] T027 [US1] D512 for deck invites in apps/api/src/services/auth.service.ts:
  - `requestMagicLink`: an unknown address whose `deckInvites.waitingFor` has a row whose inviter is still an owner (`inviterStillOwner`, D531) gets a sign-in link in any `REGISTRATION_MODE`, with the answer unchanged. The lookup runs after the existing rate-limit checks. Record `auth.magic_link` with `via = deck_invite`.
  - `signInUser`, for an unknown address: take the address lock, then pick the newest waiting invite that passes the same check. Call `register(email,'deck_invite',{ actorId: invited_by })`, accept nothing, and land on the personal deck.
  - With no waiting invite, today's path applies. Waitlist candidates are added in T046.
- [X] T028 [US1] `pnpm api:openapi` (regenerate packages/api-client)
- [X] T029 [P] [US1] `replaced` copy in apps/web/src/lib/auth-error-copy.ts: "a newer invite was sent". It copies the `expired` entry. When there is no account, the waitlist offer shows as for `invite_gone`, in apps/web/src/routes/auth.error.tsx.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the `expired` auth.error screen.
- [X] T030 [US1] apps/web/src/deck-admin/MembersSection.tsx:
  - rows key by `userId ?? inviteId`;
  - "Expired" goes in the muted meta line of a pending row;
  - an address-invite row gets Cancel through the existing Remove / Keep confirm pair, using `useCancelInvite` in apps/web/src/deck-admin/deck-admin-queries.ts.
  
  apps/web/src/deck-admin/InviteForm.tsx reads `{ member }` and only invalidates the list. It copies the `MembersSection` pending row.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the `MembersSection` pending row.

**Checkpoint**: PR 1's user-facing part works. With Phase 5's T057–T059 and the PR 1 close-out tasks, PR 1 is ready.

---

## Phase 4a: User Story 2 - Waitlist invite with a deck, single entry (Priority: P1) (PR 2)

**Goal**: A waitlist invite creates no account. A deck and role can ride on a single invite. Opening the mail registers the person and lands on the deck. "Registered" is counted.

**Independent Test**: quickstart.md step 8. Also US2 acceptance scenarios 2–5 and 7 for one entry.

### Schema and shared (PR 2)

- [X] T031 [US2] packages/db/src/schema/waitlist-entries.ts, columns as data-model.md § `waitlist_entries`:
  - `invite_expires_at` tstz;
  - `deck_invite_id` uuid FK `deck_invites` on delete set null;
  - `invite_mailed_at` tstz;
  - `registered_at` tstz;
  - CHECK `waitlist_registered_is_invited`: `registered_at is null or status = 'invited'`.
  
  In packages/db/src/schema/magic-links.ts, add `waitlistEntryId` (`waitlist_entry_id` uuid FK `waitlist_entries` on delete cascade) and CHECK `magic_links_waitlist_sign_in`: `waitlist_entry_id is null or purpose = 'sign_in'`.
- [X] T032 [US2] `pnpm db:generate` → packages/db/migrations/0034_waitlist_invite_deck.sql. Append the legacy backfill for invited entries:
  - `invite_expires_at = invited_at + interval '7 days'`;
  - `registered_at` = the earliest `magic_links.used_at` for that address, set only where one exists.
  
  Hand-write packages/db/migrations/down/0034_waitlist_invite_deck.down.sql.
- [X] T033 [P] [US2] [int] packages/db/test/waitlist-invite-deck.int.test.ts:
  - 0034 round-trips;
  - `registered_at` on a confirmed entry is refused;
  - `waitlist_entry_id` on an `invite` link is refused;
  - the legacy backfill gives an invited entry with a used link `registered_at` and one without a link none, and both get `invite_expires_at`.
- [X] T034 [P] [US2] [unit] packages/shared/src/schemas/waitlist-admin.ts:
  - invite body `{ deckId?: uuid, role?: 'reader' | 'editor' }`, strict, with `role` required when `deckId` is set (D532);
  - the entry gains `deck: { id, name } | null`, `role`, `inviteExpiresAt`, `inviteMailedAt` and `registeredAt`;
  - the invite answer gains `deckSkipped: 'already_invited' | 'already_member' | 'account_exists' | 'admin_address' | null`;
  - `counts.registered`;
  - `adminDeckListSchema` `{ data: { id, name, slug }[] }`.
  
  Tests in packages/shared/src/schemas/waitlist-admin.test.ts: owner and maintainer refused, `deckId` without `role` refused, extra keys refused.

### Tests for User Story 2 (PR 2)

- [X] T035 [P] [US2] [int] apps/api/test/admin-waitlist.int.test.ts:
  - **Invite**:
    - It leaves 0 `users` rows for the address (FR-002), sets `invite_expires_at`, and sets `invite_mailed_at` once the mail is sent.
    - With a communal deck and reader, it writes a `deck_invites` row with `invited_by` = the admin, and `entry.deck` is set. It works when the admin is not a member.
    - With an existing account, it writes no membership and no deck invite, and answers `deckSkipped: 'account_exists'`; the mail still goes out (D532).
    - With a platform admin's address, it answers `deckSkipped: 'admin_address'` and writes no deck invite.
    - The ride-along shows in the deck's members list as a pending invite from the admin. An owner's cancel stops it, and the waitlist mail then lands on the personal deck.
  - **Refusals**:
    - a personal, shared, deleted or unknown deck answers 409 `/problems/deck-not-communal`;
    - `role` `owner` or `maintainer` answers 409 `/problems/invite-role`;
    - nothing is invited (FR-014).
  - **Collisions**:
    - An open owner invite or a membership on that deck gives `deckSkipped` `already_invited` or `already_member`, `entry.deck` null, and the owner's row untouched.
    - An owner re-invite over a ride-along updates that row and detaches it: `entry.deck` is null, the waitlist mail lands on the personal deck, and the owner's mail accepts the owner's role (D532).
  - **Resend** (FR-018):
    - it keeps the deck and role, renews `invite_expires_at` and the open deck invite, and expires older links (only the newest mail works);
    - a resend after a ride-along was cancelled renews nothing on the deck, and `entry.deck` is null.
  - **Callback**:
    - unexpired, no account: register `waitlist_invite` by the admin, accept the converted membership, 302 `/d/{slug}`;
    - no deck: land on the personal deck;
    - past `invite_expires_at`: `expired`, nothing created;
    - removed entry: `invite_gone`;
    - account exists (registered first through a sign-in link): sign in and accept the ride-along's membership if live; an entry with no ride-along lands on the personal deck;
    - admin gone (D531): with the entry's admin soft-deleted, or the service rebuilt with a `PLATFORM_ADMINS` list without them, opening answers `invite_gone`, creates nothing and records `waitlist.registered` refused · `inviter_gone`; a resend by another admin makes the new mail work;
    - ride-along on a deck soft-deleted since: registers `waitlist_invite`, no membership, lands on the personal deck;
    - every case sets `registered_at`, the existing-account case included;
    - `waitlist.registered` records registered with `via = waitlist_invite`, and refused with `expired`, `removed` or `inviter_gone`.
  - **Counts and decks**:
    - `counts.registered` counts invited entries with `registered_at`;
    - `GET /admin/decks` lists only live communal decks, sorted by name, and non-admins are refused.
- [X] T036 [P] [US2] [int] In apps/api/test/registration-gate.int.test.ts:
  - **FR-019**: an invited entry's address that registers through a deck-invite mail, a link invite or a sign-in link gets `registered_at`, keeps `status = 'invited'`, and records `waitlist.registered` with the door.
  - **FR-007**: an unknown address with an unexpired invited entry gets a sign-in link in waitlist mode. Opening it:
    - registers `waitlist_invite` by the admin, never `deck_invite` by the admin (D512);
    - the request records `auth.magic_link` with `via = waitlist_invite`;
    - leaves the ride-along as a pending membership, not accepted;
    - lands on the personal deck.
  - Over the per-email limit, an unknown address with an unexpired invited entry gets 429 and no link.
- [X] T037 [P] [US2] [unit] `waitlist.admin` events in apps/api/src/services/waitlist-admin.service.test.ts:
  - invited and resent, with `deckId` and `role` when attached and `wasExpired` on resent;
  - `deck_skipped · already_invited|already_member|account_exists`, and `deck_skipped · admin_address` at warn;
  - refused · `not_invitable`, `deck_not_communal`, `invite_role`;
  - `register` is never called.
- [X] T038 [P] [US2] [unit] apps/web/src/admin/WaitlistRow.test.tsx:
  - Invite reveals the deck select (from `GET /admin/decks`, "No deck" first) and a role select with Reader and Editor only, with Send and Cancel. Send posts `{ deckId, role }`, or no body for no deck.
  - An invited row shows "Registered" with no resend when `registeredAt` is set, and "Not mailed" when `inviteMailedAt` is null.
  - `deckSkipped` shows the reason.
- [X] T039 [P] [US2] [e2e:full] In e2e/tests/full/waitlist-admin.spec.ts (`@full`):
  - **Happy path**: a confirmed entry is invited from its row with a communal deck and reader. Opening the mail from the mailbox, then the consent question, lands on the deck with the welcome. The row then shows Registered.
  - **Negative path**: an entry invited with no deck lands on the personal deck.

### Implementation for User Story 2 (PR 2)

- [X] T040 [US2] In `register()` in apps/api/src/services/users.service.ts, every created user sets `registered_at` on the address's invited entry and records `waitlist.registered` with `via` = the door (D511, FR-019). Add `markRegistered(tx, { email, now })` in apps/api/src/repositories/waitlist.repo.ts.
- [X] T041 [US2] Rewrite `invite()` in apps/api/src/services/waitlist-admin.service.ts per contracts/waitlist-admin.md § `POST /admin/waitlist/{id}/invite`:
  - **No `register()`**.
  - Validate the deck: live, with `kind = 'communal'`. Refuse any role but `reader` or `editor` (`invite_role`, D532).
  - Set `invite_expires_at = now + WAITLIST_INVITE_TTL_DAYS`.
  - Ride the deck along:
    - for an address with no account, `deckInvites.insertIfAbsent` with `invited_by` = the admin and `expires_at = invite_expires_at`;
    - for an existing account, nothing (`deckSkipped: 'account_exists'`);
    - for a platform admin's address (`platformAdmins.is`), nothing (`deckSkipped: 'admin_address'`, warn).
  - On a collision, set `deckSkipped`.
  - After commit, mail a magic link with `purpose = 'sign_in'` and `waitlist_entry_id`, then set `invite_mailed_at`.
  - **Resend** sets the entry's `invited_by` to the resending admin (D531) and renews the entry and, only while it is open, the deck invite. It expires older links of the entry and ignores the body.
  - `entry.deck` is set only while the deck invite is open or converted.
  - Record `waitlist.admin`.
  
  Factor the per-entry step into one function, so the cohort in T053 reuses it.

  In apps/api/src/services/memberships.service.ts, an owner re-invite that updates a ride-along row clears `waitlist_entries.deck_invite_id` in the same transaction (`detachDeckInvite(tx, inviteId)` in apps/api/src/repositories/waitlist.repo.ts, D532).
- [X] T042 [US2] Waitlist door in `consume()` in apps/api/src/services/auth.service.ts, per contracts/waitlist-admin.md § Callback:
  1. Take the address lock, then lock the entry.
  2. Refuse when it is past `invite_expires_at` (`expired`), removed (`invite_gone`), or its `invited_by` is not a live user who is still a platform admin (`invite_gone`, event reason `inviter_gone`, D531). Wire `platformAdmins` into the auth service.
  3. Find or `register(email,'waitlist_invite',{ actorId: invited_by })`. When the account already exists, set `registered_at` on the entry here (`markRegistered`), because `register()` only sets it for a created user.
  4. Accept the ride-along's membership (`membership_id` of `entry.deck_invite_id`) if it is live and the deck is not deleted, and set `next` to `/d/{slug}`. Otherwise land on the personal deck.
  5. Record `waitlist.registered` (registered, or refused · expired, removed, inviter_gone).
- [X] T043 [US2] `GET /admin/decks` in apps/api/src/routes/admin-decks.ts:
  - platform-admin only (`createPlatformAdmins`);
  - backed by `listLiveCommunal()` in apps/api/src/repositories/decks.repo.ts, sorted by name, with `limit 200` and a `shortcut:` comment;
  - mounted in apps/api/src/app.ts.
  
  apps/api/src/routes/admin-waitlist.ts accepts the invite body and returns `deckSkipped`. `counts.registered` comes from apps/api/src/repositories/waitlist.repo.ts.
- [X] T044 [US2] `pnpm api:openapi` (regenerate packages/api-client)
- [X] T045 [US2] Web:
  - `useAdminDecks` and the invite mutation body in apps/web/src/admin/waitlist-queries.ts;
  - inline deck and role selects with Send and Cancel after Invite, plus "Registered" / "Not mailed" in the muted meta line and the `deckSkipped` notice, in apps/web/src/admin/WaitlistRow.tsx;
  - copy in apps/web/src/admin/waitlist-copy.ts;
  - the registered count in apps/web/src/admin/WaitlistScreen.tsx.
  
  It copies the `InviteForm` role `<select>` in a `.field-group` and the `WaitlistRow` meta line, with a CSS rule for every new class.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `InviteForm` and the current `WaitlistRow`.
- [X] T046 [US2] Add waitlist candidates to D512 in apps/api/src/services/auth.service.ts:
  - `requestMagicLink` also lets through an unknown address with an unexpired invited entry whose admin is still a platform admin (D531), with `via = waitlist_invite`.
  - `signInUser`'s candidates become open `deck_invites` that no unexpired invited entry points to, plus unexpired invited entries, newest first.
  - A ride-along counts as its entry: the door is `waitlist_invite` by the admin.
  - Add `findInvitedUnexpired(email, now)` in apps/api/src/repositories/waitlist.repo.ts.

**Checkpoint**: PR 2 is ready after its close-out tasks. A single waitlist invite with a deck works end to end.

---

## Phase 4b: User Story 2 - Cohorts (Priority: P1) (PR 3)

**Goal**: One action invites the oldest confirmed entries of a kind, with a deck and role, capped by `WAITLIST_COHORT_MAX`.

**Independent Test**: quickstart.md step 9. Also US2 acceptance scenarios 1, 2 and 6.

- [ ] T047 [P] [US2] Constants and env:
  - `WAITLIST_COHORT_MAX_DEFAULT = 30` in packages/shared/src/waitlist/constants.ts;
  - env `WAITLIST_COHORT_MAX: positiveInt(WAITLIST_COHORT_MAX_DEFAULT)` in apps/api/src/env.ts;
  - the README.md env table, infra/docker-compose.yml `x-api-env` and a CHANGELOG.md entry (optional, not Action required).
- [ ] T048 [P] [US2] [unit] Cohort schemas in packages/shared/src/schemas/waitlist-admin.ts:
  - request `{ kind: WaitlistKind, size: int 1..WAITLIST_COHORT_MAX, deckId?: uuid, role?: 'reader' | 'editor' }`, strict, with `role` required with `deckId`;
  - response `{ requested, invited, mailFailed, deckSkipped, entries }`;
  - the list answer gains `cohortMax`.
  
  Tests in packages/shared/src/schemas/waitlist-admin.test.ts.

### Tests (PR 3)

- [ ] T049 [P] [US2] [int] apps/api/test/waitlist-cohort.int.test.ts (new):
  - With 5 confirmed `community` entries and size 3, the 3 oldest are invited, 3 mails go to the mailbox, and 0 `users` rows exist for them (FR-015, FR-002).
  - Size is capped at `min(size, WAITLIST_COHORT_MAX, confirmed)`. Size 0 or above the max answers 400.
  - With nothing confirmed, the answer is `invited: 0`.
  - Two cohorts run concurrently invite disjoint entries, and no entry is mailed twice (FR-017, `SKIP LOCKED`).
  - A failing mail for one entry leaves its `invite_mailed_at` null and the rest mailed. A resend then mails it.
  - Deck refusals (`deck-not-communal`, `invite-role`) invite nothing.
  - `deckSkipped` counts collisions.
  - One `waitlist.cohort` event records requested, actual, mailFailed, kind, deckId and role, plus one `waitlist_events` row per entry.
  - An owner re-invite over a cohort ride-along wins.
- [ ] T050 [P] [US2] [unit] apps/web/src/admin/CohortForm.test.tsx:
  - the preview "Invite N" equals `min(size, cohortMax, counts of kind)`, and Confirm is disabled at 0;
  - the role select offers Reader and Editor only;
  - submit posts the body;
  - the result shows invited, mailFailed and deckSkipped.
- [ ] T051 [P] [US2] [e2e:full] In e2e/tests/full/waitlist-admin.spec.ts (`@full`):
  - **Happy path**:
    - 3 confirmed entries of a kind, cohort size 2 with a communal deck and reader;
    - the preview says 2;
    - after Confirm, the 2 oldest are invited;
    - opening one mail from the mailbox lands on the deck with the welcome.
  - **Negative path**: a kind with no confirmed entries shows "Invite 0" with Confirm disabled.

### Implementation (PR 3)

- [ ] T052 [US2] `pickCohort(tx, { kind, limit })` in apps/api/src/repositories/waitlist.repo.ts selects confirmed entries of the kind, oldest first, with `FOR UPDATE SKIP LOCKED LIMIT`.
- [ ] T053 [US2] `cohort()` in apps/api/src/services/waitlist-admin.service.ts:
  - validate the deck and role once;
  - pick `min(size, WAITLIST_COHORT_MAX)` entries in one transaction and run the T041 per-entry step for each;
  - after commit, mail each in turn, set `invite_mailed_at`, and log failures with `waitlist.mail`;
  - record `waitlist.cohort` (warn when `mailFailed > 0`);
  - add a `shortcut:` comment: mails inline, move to a pg-boss job if the cap is raised.
- [ ] T054 [US2] `POST /admin/waitlist/cohorts` with its OpenAPI definition (200, 400, 409) in apps/api/src/routes/admin-waitlist.ts. `cohortMax` goes on `GET /admin/waitlist`.
- [ ] T055 [US2] `pnpm api:openapi` (regenerate packages/api-client)
- [ ] T056 [US2] `CohortForm` in apps/web/src/admin/CohortForm.tsx, mounted above the list in apps/web/src/admin/WaitlistScreen.tsx, with `useInviteCohort` in apps/web/src/admin/waitlist-queries.ts and copy in apps/web/src/admin/waitlist-copy.ts.
  - It is a `.field-group` with Kind, Size (number input), Deck and Role, then an "Invite N" primary button. It copies `InviteForm` and the waitlist Kind select, with a CSS rule for every new class.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `InviteForm`.

**Checkpoint**: PR 3 is ready after its close-out tasks.

---

## Phase 5: User Story 3 - One registration, whatever the door (Priority: P2)

**Goal**: Every door registers the same way, converts the other waiting invites, and records the door and who opened it.

**Independent Test**: quickstart.md steps 2, 6 and 8, plus T060.

- [X] T057 [P] [US3] [int] Link door in apps/api/test/invite-links.int.test.ts (PR 1):
  - an unknown address through a link registers `link_invite` with `registered_by` = the link's creator (FR-006);
  - its other open deck invites become pending, not accepted (FR-008);
  - a link opened concurrently with a deck-invite mail for the same address gives one user and no deadlock.
- [X] T058 [US3] apps/api/src/services/auth.service.ts (PR 1):
  - `inviteLinkUser()` takes the address lock before locking the link;
  - it registers with `'link_invite'` (D513);
  - existing link-invite tests in apps/api/test/auth.int.test.ts expect `link_invite` from now on.
- [X] T059 [P] [US3] [unit] Every reason records `users.register` with `registered_via` and `registered_by` in apps/api/src/services/users.service.test.ts (PR 1).
- [X] T060 [US3] [int] Cross-door check in apps/api/test/registration-gate.int.test.ts (PR 2, needs T042).
  - Doors: deck-invite mail, link invite, waitlist invite with and without a deck, a sign-in link through a waiting invite, and open sign-in (open mode).
  - Each door gives:
    - exactly one user and one personal deck;
    - the right `registered_via` and `registered_by`;
    - the right landing (`/d/{slug}`, or the personal deck);
    - an address with a second deck invite has it pending, not accepted (US3 scenarios 1–3, SC-004, SC-006).

**Checkpoint**: All stories work and the doors agree.

---

## Phase 6: Close-out

**Purpose**: Keep the repository's docs and gates true. Run the gate tasks once per PR.

- [X] T061 Per PR: `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int && pnpm budget`
- [X] T062 Per PR, e2e at the plan's tier:
  - PR 1: `@smoke` passes in CI's `e2e` job, and `pnpm test:e2e --grep @full` passes for registration-gate.spec.ts;
  - PRs 2–3: `pnpm test:e2e --grep @full` passes for waitlist-admin.spec.ts.
- [X] T063 [P] PR 1:
  - docs/adr.md gets ADR-088 (D503, D504, D512, D531, D533) and marks ADR-027's "an invite creates the user" superseded;
  - docs/architecture.md gets one index row (keep it under 250 lines);
  - CLAUDE.md "Registration gate" line: `link_invite`, and no account before opening; "Roles" line: an invite works only while its inviter is still an owner (D531).
- [ ] T064 [P] docs/design/auth.md, PR 1: address invites, the callback doors with the address lock, the D512 sign-in link, the TTLs, and the runbook expiry query from quickstart.md with the `wasExpired` note. docs/design/waitlist.md, PRs 2–3: invite with a deck (D532 limits), Registered, cohorts, the runbook query, and the legacy overcount note.
  - infra/README.md gets a § Registration table (event, jq query, alert when), as § Waitlist admin, for plan.md § Accountability's alerting rows. PR 1: `deck_invite.open` refused > 20/h. PR 2: `waitlist.registered` refused > 20/h, `waitlist.admin` deck_skipped · admin_address > 0. PR 3: `waitlist.cohort` mailFailed > 0.
- [ ] T065 At close-out, move the implementation-notes.md deviations into the "Deviations" lists of docs/design/auth.md and docs/design/waitlist.md.
- [ ] T066 PLAN.md: link 055 under the first communal deck launch, stage 4. community-go-list.md Tracking: tick H7 and G18 on the last merge, with deviations and additions in the progress log.
- [X] T067 Run quickstart.md validation, the steps for each PR as it lands, and record the result in specs/055-one-registration-flow/implementation-notes.md.
- [X] T068 `/speckit-converge` until Converged, then `/ponytail:ponytail-review`, before each PR.

---

## Dependencies & Execution Order

- **Setup (Phase 1)**: T001 and T003 run in parallel. T002 waits for T006 (enum migration order).
- **Foundational (Phase 2)**: T004 → T005 → T006 → T002 → T007. Then T008, T009, T011 and T012 in parallel, T010 after T009, then T013. Blocks every story.
- **US1 (Phase 3)**: after Phase 2. Tests T014–T022 first, then T023 → T024 → T025 → T026 → T027 → T028. T029 and T030 come after T028.
- **US3, PR 1 part (T057–T059)**: after T013, alongside US1. These ship in PR 1.
- **US2 PR 2 (Phase 4a)**: after PR 1 merges. T031 → T032, then T033 and T034, then the tests T035–T039, then T040 → T041 → T042 → T043 → T044 → T045 → T046.
- **T060**: after T042.
- **US2 PR 3 (Phase 4b)**: after PR 2 merges. T047 and T048, then T049–T051, then T052 → T053 → T054 → T055 → T056.
- **Close-out**: T061, T062, T067 and T068 run per PR. T063 goes in PR 1. T064 follows its PR. T065 and T066 come at the last PR.

### Within each story

- Tests are written first and fail.
- Then schema → repository → service → route → `api:openapi` → web.

## Parallel Examples

- **Setup**: T001 and T003 together.
- **Foundational**: T008, T009, T011 and T012 together after T007.
- **US1**: T014–T022 together. T029 alongside T030 after T028.
- **US2 PR 2**: T033 and T034 together. T035–T039 together.
- **US2 PR 3**: T047 and T048 together. T049–T051 together.
- **Close-out**: T063 and T064 together.

## Implementation Strategy

1. **MVP = PR 1** (Phases 1–3 plus T057–T059): no account before an invite mail is opened, existing-account invite expiry, cancel, and the FR-007 sign-in link. This closes the core of G18, and the smoke journey goes green.
2. **PR 2** (Phase 4a, then T060): waitlist invites stop creating accounts, a deck rides on a single invite, and Registered is counted.
3. **PR 3** (Phase 4b): cohorts. This is stage 4 at real size.
4. Close-out per PR; converge and review before each PR.

## Traceability check

Every row of plan.md § Invariant → test traceability maps to a task:

| Requirement or rule | Tasks |
|---------------------|-------|
| FR-001 | T014, T021 |
| FR-003/FR-004 | T014, T021 |
| FR-005 | T021, T039, T051 |
| FR-006 (`link_invite`) | T057, T059 (PR 1); T060 (PR 2) |
| FR-007 | T017, T022, T036 |
| FR-008 | T014, T057, T060 |
| FR-009 (both orders, concurrent opens, address lock) | T014, T057 |
| Race heal (open on an existing account) | T014 |
| Resend skips a cancelled ride-along | T035 |
| Ride-along never overwrites; owner re-invite wins | T035, T049 |
| FR-007 door never `deck_invite` by an admin | T036 |
| FR-010 | T017 |
| FR-011 | T016 |
| FR-012 | T015, T020 |
| FR-013 | T014, T020 |
| One live invite per (deck, address) | T008, T014 |
| FR-002 | T035, T049 |
| FR-014 | T034, T035 |
| FR-015/FR-016 | T049, T050 |
| FR-017 | T049 |
| FR-018 | T035 |
| FR-019 | T036 |
| US2 cohort mail → deck | T051 |
| FR-020 | existing suites stay green (T061) |

Accountability rows:

| Event | Tasks |
|-------|-------|
| `deck_invite.send` | T018 |
| `deck_invite.cancel` | T015 |
| `deck_invite.open` | T014 |
| Expiry runbook | T064, T067 |
| `users.register` | T059 |
| `auth.magic_link` | T019, T036 |
| `deck_invite.convert` | T012 |
| `waitlist.admin` | T037 |
| `waitlist.cohort` | T049 |
| `waitlist.registered` | T035, T036 |

## Notes

- Log decisions the plan did not make, and deviations, in specs/055-one-registration-flow/implementation-notes.md.
- Commit per task or logical group (`feat(api): …`, `feat(web): …`).

## Phase 7: Convergence (PR 1)

- [X] T069 Record `deck_invite.cancel` (membershipId, actorId, deckId) in `remove()` when the removed membership is pending (`acceptedAt` null) in apps/api/src/services/memberships.service.ts, with one assertion in apps/api/test/memberships.int.test.ts per Constitution VIII, T009 (partial)
- [X] T070 Tick T063 and add the migration renumbering (0033_deck_invites, 0034_link_invite_reason; PR 2's is 0035), the 303 callback redirect and the address-lock-before-link-lock order to the Deviations list of docs/design/auth.md per T065, T006, T007 (partial)
- [X] T071 Change "302" to "303" for the callback redirect in specs/055-one-registration-flow/contracts/deck-invites.md per D26 (contradicts, doc only)
- [X] T072 Reword the `MEMBER_INVITE_TTL_DAYS` description in README.md to cover existing-account typed and username invites only, after checking how link invites set expiry per T001 (partial)
