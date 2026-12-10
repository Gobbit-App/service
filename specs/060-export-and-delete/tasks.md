---
description: "Task list for 060 self-serve export and delete"
---

# Tasks: Self-serve export and delete

**Input**: Design documents from `/specs/060-export-and-delete/`

**Prerequisites**: plan.md, spec.md, research.md (D570–D584), data-model.md, contracts/api.md, contracts/export-format.md, quickstart.md

**Tests**: REQUIRED. Constitution principle V: every task that adds logic has a matching test task at the
right tier, and every row of the plan's traceability table maps to a test task.

**Organization**: Tasks are grouped by user story:

- US1 (P1) is the export. It stands alone and is the MVP.
- US2 (P1) is closing, undoing and erasing an account.
- US3 (P1) is what happens to decks the person owns with other people: the heir choice, waiting decks and the admin screen.
- US4 (P2) is the owner's own "Hand over this deck".

The hand-over service is shared by US2, US3 and US4, so it sits in Foundational. US4 adds only its route and screen.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1–US4 (spec.md)
- **[Tier]**: test tasks only: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]` (plan: one `@smoke` journey, variants `@full`, D583)
- **UI tasks** name the sibling from the plan's "UI reference" line and end with the screenshot requirement (constitution X)

## Phase 0: Before starting

- [x] T000 Settle the open items in plan.md § Settle before starting (all decided; the tasks below follow the answers):
  - [x] branch merged with `origin/main` (058 and 059 included; commit `c8f7d94`);
  - [x] `ACCOUNT_UNDO_DAYS` = 7 and `EXPORT_PER_HOUR` = 2, code constants;
  - [x] **Access after undo** (2026-12-07): at close, keep the person's `owner` membership on each handed-over or waiting deck, hidden by `deleted_at`, so undo within the window brings it back (FR-017, FR-021);
  - [x] **Proposals during the window** (2026-12-07): they stay until erasure, which deletes them (FR-009);
  - [x] **Waiting decks after undo** (2026-12-07): covered by the kept `owner` membership;
  - [x] **Decks with no co-owner** (2026-12-07, FR-007, FR-008, FR-023): any accepted member can be chosen as heir; without one, a deck with members waits and a deck with no other member goes offline at close (soft-delete + `purgeDeck`) and comes back on undo; closing requires `acknowledged: true` whenever a deck waits or goes offline;
  - [x] **Export** (2026-12-07): event mutes in, invite links out (FR-002);
  - [x] E7a (privacy notice) owns the log and backup rotation periods (FR-015, D581). Nothing to build here.

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the schema, the limits, the shared DTOs, a waiting-safe codebase and the hand-over service. Every story needs some of it.

- [X] T001 [P] Add packages/db/src/schema/account-deletions.ts (`accountDeletions`) and export it from the schema index (data-model § New table `account_deletions`):
  - `id` "uuid PK"; `user_id` "uuid null → `users.id` `ON DELETE SET NULL`";
  - `closed_at` "timestamptz not null default now()"; `erase_after` "timestamptz not null";
  - `undo_token_hash` "text null, unique"; `undone_at`, `erasing_at`, `erased_at` "timestamptz null";
  - `decks_handed_over`, `decks_waiting`, `decks_removed` "smallint not null default 0";
  - every timestamp `timestamp({ withTimezone: true, precision: 3, mode: 'date' })`.
- [X] T002 [P] Add packages/db/src/schema/deck-owner-changes.ts (`deckOwnerChanges`) and export it (data-model § New table `deck_owner_changes`):
  - `deck_id`, `from_user_id`, `to_user_id`, `actor_user_id`, `deletion_id`: uuid null, each FK `ON DELETE SET NULL`;
  - `reason` "text not null, CHECK in (`owner`, `deletion_default`, `deletion_choice`, `admin`, `waiting`)";
  - `request_id` "text null"; `created_at` "timestamptz not null default now()";
  - index `(deck_id, created_at)`.
- [X] T003 Change packages/db/src/schema/decks.ts and packages/db/src/schema/username-holds.ts (data-model § Changed):
  - `decks.owner_account_id` becomes **nullable** ("FK still `ON DELETE CASCADE`"); add `owner_waiting_since timestamptz null`;
  - `username_holds.released_by`: "`ON DELETE CASCADE` → `ON DELETE SET NULL`, and it becomes nullable".
- [X] T004 Run `pnpm db:generate` for packages/db/migrations/0039_account_deletion.sql (take the next free number if `0039` is taken), then hand-add what Drizzle does not generate:
  - CHECK `account_deletions_window_chk`: `erase_after > closed_at`;
  - CHECK `account_deletions_end_chk`: `undone_at IS NULL OR (erasing_at IS NULL AND erased_at IS NULL)`;
  - partial index `account_deletions_due_idx` on `(erase_after) WHERE undone_at IS NULL AND erased_at IS NULL`;
  - trigger `deck_owner_changes_to_guard` (`BEFORE INSERT`): `(reason = 'waiting') = (to_user_id IS NULL)`. It is a trigger, not a CHECK, so a later `SET NULL` does not violate it;
  - CHECK `decks_waiting_chk`: `(owner_account_id IS NULL) = (owner_waiting_since IS NOT NULL)`;
  - CHECK `decks_personal_owned_chk`: `kind <> 'personal' OR owner_account_id IS NOT NULL`;
  - partial index `decks_waiting_idx` on `(owner_waiting_since) WHERE owner_waiting_since IS NOT NULL AND deleted_at IS NULL`;
  - `users_username_hold_guard_fn()`: `released_by <> NEW.id` → `released_by IS DISTINCT FROM NEW.id`.

  Hand-write packages/db/migrations/down/0039_account_deletion.down.sql: `RAISE` while any deck has `owner_account_id IS NULL`, then restore NOT NULL, the cascade FK and the old guard, and drop the new objects. No backfill.
- [X] T005 [int] In packages/db/test/migrations.int.test.ts, add the step to the hardcoded rollback chain and test:
  - 0039 round-trips (up → down → up);
  - the down file refuses while a deck is waiting;
  - `decks_waiting_chk` and `decks_personal_owned_chk` refuse a mismatched row and a personal deck with no owner;
  - `account_deletions_end_chk` refuses `undone_at` with `erasing_at`;
  - `deck_owner_changes_to_guard` refuses `waiting` with a `to_user_id` and a non-`waiting` reason without one, and a later `SET NULL` on `to_user_id` succeeds;
  - a username hold whose `released_by` became null refuses every user until `hold_until`.
- [X] T006 [P] In packages/shared/src/limits.ts, add `ACCOUNT_UNDO_DAYS = 7`, `EXPORT_PER_HOUR = 2` and `ACCOUNT_ERASE_CRON = '30 4 * * *'` (D584, plan § Limits). Plain code constants, no env var
- [X] T007 [P] Add packages/shared/src/account-deletion.ts and export it from the root index (contracts/api.md § Account deletion):
  - `deletionPreviewSchema`: `blocked` (`'platform_admin' | null`) and `decks[]` with `deckId`, `name`, `outcome` (`handover` | `waiting` | `removed`), `members[]` `{ userId, name, role }` and `heirUserId` (uuid or null);
  - `deletionConfirmSchema`: `confirm: z.literal(true)`, `acknowledged: z.literal(true).optional()`, `decks[]` `{ deckId, outcome, heirUserId }`, refined so `handover` needs a `heirUserId` and any `waiting` or `removed` deck needs `acknowledged` (issue reason `not_acknowledged`, FR-023);
  - `reopenAccountSchema`: `{ token: string }`;
  - their types.
- [X] T008 [P] Add packages/shared/src/schemas/deck-owner.ts and export it from the schemas index (contracts/api.md § Hand-over, § Platform admin):
  - `deckOwnerChangeSchema`: `{ userId: uuid }`, used by both `PUT` owner routes;
  - `waitingDeckListSchema`: `decks[]` `{ deckId, name, slug, waitingSince, members[] { userId, name, role, joinedAt } }`, with no address field.
- [X] T009 [P] [unit] packages/shared/src/account-deletion.test.ts and packages/shared/src/schemas/deck-owner.test.ts:
  - the confirm schema refuses `confirm: false` or missing, an unknown `outcome`, a non-uuid heir, `handover` with no heir, and a `waiting` or `removed` deck without `acknowledged`;
  - the confirm schema accepts all-`handover` decks without `acknowledged`;
  - the preview accepts `heirUserId: null`;
  - the waiting-deck schema strips an `email` key on a member.
- [X] T010 Make the API and web safe for a nullable `decks.ownerAccountId` (research D577 watch-outs). Run `pnpm typecheck` and fix every use, then review every join and every `listByAccount(deck.ownerAccountId)` in apps/api/src: the deck list, the members list (implicit owner first), `guardLastOwner`, `inviterStillOwner`, `creatorIsOwner`, the public deck, notifications and `/admin/decks`. An inner join through the owner account becomes a left join wherever a waiting deck must still appear. `resolveRole` gives nobody the implicit owner role on a waiting deck. Every member query (member lists, co-owner detection, heir and assignable members, `guardLastOwner`) excludes memberships of closed accounts (`users.deleted_at` set), so a closed former owner's hidden `owner` membership is never listed, counted or assignable. Record each changed query in specs/060-export-and-delete/implementation-notes.md. The proof is `waiting-deck.int.test.ts` (T044)
- [X] T011 [P] Add apps/api/src/repositories/deck-owner-changes.repo.ts: `insert(tx, row)` with deck, from, to, actor, reason, deletion id and request id (ids only)
- [X] T012 Add the "You now own a deck" mail to apps/api/src/mail/templates.ts and apps/api/src/mail/copy.ts:
  - in the deck's language (`MAIL_COPY[deck.language]`, `en` and `he`, whole sentences);
  - deck name, the display name of the person who handed it over (none for `admin` and deletion reasons), and a link to the deck;
  - with copy tests in apps/api/src/mail/copy.test.ts and apps/api/src/mail/templates.test.ts.
- [X] T013 Add `decks.service.handOver(tx, { deckId, toUserId, actor, reason, deletionId?, keepFormerOwner })` (`keepFormerOwner`: true for Story 4 and for a deletion; false for `admin`) in apps/api/src/services/decks.service.ts, plus `decks.repo` / `memberships.repo` helpers. Follow D576 in this order:
  1. lock the deck and refuse a personal deck (`personal_deck`), the caller as target (`self`) and a target who is not a live accepted member (`not_member`). "Live" means the membership is not soft-deleted **and** the user has no `deleted_at`: a closed account is never a target, so a deck never goes to someone whose erasure would cascade it away (SC-007);
  2. soft-delete the target's membership;
  3. move `decks.owner_account_id` to the target's account and clear `owner_waiting_since`;
  4. only after step 3 (`memberships_reject_owner_account`, 0005): upsert an accepted `owner` membership for the former owner, when `keepFormerOwner` is true. For a closing account, `users.deleted_at` hides it, undo brings it back and erasure cascades it away;
  5. insert the `deck_owner_changes` row in the same transaction.

  After commit, the caller mails the new owner (T012), runs `purgeDeck` and records `deck.owner_change · changed · <reason>` in apps/api/src/services/decks.events.ts. Also add `decks.service.startWaiting(tx, { deckId, actor, deletionId, requestId })`: it sets `owner_account_id = null`, `owner_waiting_since = now()`, then upserts the former owner's `owner` membership, and inserts the `waiting` row. US3 adds the admin mail and events on top.
- [X] T014 [int] apps/api/test/deck-handover.int.test.ts, service level:
  - after `handOver`, the target resolves as owner and passes `deck.delete`; the former owner is a co-owner who does not;
  - with `keepFormerOwner: false`, the former owner keeps no membership;
  - the audit row holds deck, from, to, actor and reason;
  - a personal deck, `self` and a pending, removed or non-member target are refused, with nothing written;
  - a co-owner whose account is closed (`users.deleted_at` set) is refused as a target;
  - cards, categories, other members, invites, `isPublic` and `language` are unchanged;
  - `startWaiting` leaves the deck with no owner, a `waiting` audit row and the former owner's `owner` membership.

**Checkpoint**: migration applied, DTOs in place, a waiting deck typechecks and the hand-over service works

---

## Phase 2: User Story 1 - Download my data (Priority: P1) 🎯 MVP

**Goal**: Settings → Your data → "Download my data" saves `gobbit-export-YYYY-MM-DD.json`. It holds every FR-002 record kind, nothing of another member and no secret. A third request in the same clock hour answers 429.

**Independent Test**: build a person with one of each kind of record, plus a second member in a shared deck. Download the export. Every kind is present, nothing of the second member beyond what the first sees, and no token, session id or push key (quickstart step 1).

### Tests for User Story 1

- [X] T015 [P] [US1] [unit] packages/shared/src/account-export.test.ts: `accountExportSchema` accepts the export-format.md example, strips unknown keys (a `creator`, `email` on a member, a `tokenHash`) and refuses a missing `format` or `version`
- [X] T016 [P] [US1] [unit] apps/api/src/services/export.service.test.ts with faked repos:
  - image `publicId`s become delivery URLs through the public pages' helper, and `coverUrl` likewise;
  - `favorites` on other people's cards carry the title only;
  - `invitesSent` has no address;
  - `devices` lists descriptions only, and `googleSignIn` has no subject id;
  - proposals come with `status: "proposed"`.
- [X] T017 [US1] [int] apps/api/test/account-export.int.test.ts (SC-001, SC-002, FR-003–FR-004):
  - a fixture fills every FR-002 kind for person A, plus member B in a shared deck;
  - every kind is present; nothing of B (name, username, address) appears anywhere in the body;
  - left out: a card in a category A can no longer see, a soft-deleted card, an unrevealed reminder of someone else, an invite link A created, and every token value, hash and push key;
  - a third `GET /me/export` in the same clock hour answers 429 `/problems/rate-limited` with `Retry-After`;
  - `me.export` events: served with `cardCount` and `bytes`, and limited;
  - a person with a few hundred cards gets the answer well within 30 s (timed).

### Implementation for User Story 1

- [X] T018 [P] [US1] Add packages/shared/src/account-export.ts with `accountExportSchema` and its type, exactly the fields in contracts/export-format.md (`format: "gobbit-account-export"`, `version: 1`). Add the `"./account-export"` subpath to packages/shared/package.json
- [X] T019 [US1] Add apps/api/src/repositories/account-export.repo.ts with read-only queries for one user: profile and consent history, memberships, cards they created (through `visibleCategoriesWhere(role)` and `itemRevealedWhere()`, live only) with categories and sources, the personal deck's categories, favorites, event mutes, survey answers, shares sent, address invites sent (not invite links), search history, sessions, push subscriptions, ingest tokens and the Google identity. The plan does not name this repo: log it in implementation-notes.md
- [X] T020 [US1] Add apps/api/src/services/export.service.ts and export.events.ts:
  - build the document, then `accountExportSchema.parse` it before returning;
  - limit with the existing `rateLimits` at `EXPORT_PER_HOUR` per user per clock hour (a new key in `rateKeys`);
  - record `me.export · served | limited`.
  - Wire it in apps/api/src/services/index.ts.
- [X] T021 [US1] Add apps/api/src/routes/me-export.ts (`GET /me/export`, signed in, 200 `accountExportSchema`, 429), register it, and run `pnpm api:openapi`
- [X] T022 [P] [US1] Add apps/web/src/settings/export.ts: fetch `/me/export` through the api client and save the blob as `gobbit-export-YYYY-MM-DD.json`, following `downloadEventIcs` in apps/web/src/event-cards/add-to-calendar.ts. Add [unit] apps/web/src/settings/export.test.ts for the file name and the 429 message
- [X] T023 [US1] Add a "Your data" section to apps/web/src/settings/SettingsScreen.tsx, copying `PrivacySection` (`SettingsSection` + action row):
  - a "Download my data" button that shows "Try again later" on 429;
  - disabled offline (`useOnline` from apps/web/src/api/offline.ts);
  - [unit] test in apps/web/src/settings/SettingsScreen.test.tsx.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `PrivacySection`.
- [X] T024 [US1] [e2e:full] e2e/tests/full/export.spec.ts: sign in, make a personal card and a shared-deck card, download, parse the file, check both cards are there with `format`/`version` and that no token is in it; offline, the button is disabled

**Checkpoint**: US1 is shippable on its own

---

## Phase 3: User Story 2 - Delete my account (Priority: P1)

**Goal**: Settings → Delete account explains what goes and what stays, links to the export, and confirms in a sheet. Closing ends every session, token and push subscription, silences the address and mails an undo link. Undo within 7 days reopens the account. After that the daily job erases everything that identifies the person.

**Independent Test** (Phase 11.4 demo): export a test person, delete them, and check that their card in a shared deck remains with "Member" as creator, and that signing in with their address no longer reaches the account (quickstart steps 2, 4, 5 and 6).

### Tests for User Story 2

- [X] T025 [P] [US2] [int] apps/api/test/account-closed-address.int.test.ts (FR-012, FR-022), during the window:
  - `POST /auth/magic-link` answers the same 202 with no link created and no mail (`auth.magic_link · dropped · account_closed`);
  - `POST /waitlist` and the landing form answer as today with no entry and no mail;
  - invite callback, link-invite accept, waitlist invite and the Google callback refuse registration with `AccountClosed` (`users.register · refused · account_closed`), Google redirecting to `/auth/error?reason=closed`;
  - an invite typed to the address is created and its mail dropped (`mail.send · dropped · account_closed`);
  - the closing mail with `allowClosed` is sent;
  - a due reminder for the person sent by the worker's notify tick, and each other template that can reach the address, is dropped (plan risk: one decorator in API and worker);
  - each event carries an `emailHash`, never the address.
- [X] T026 [P] [US2] [unit] apps/api/src/services/account.service.test.ts with faked repos:
  - a platform admin gets `blocked: 'platform_admin'` and a confirm answers 403;
  - the preview never lists the personal deck; the default outcomes follow the deck's members (co-owner → `handover`, other members → `waiting`, none → `removed`);
  - `members` lists every live accepted member, co-owners first; the default heir is the longest-standing co-owner, else null; a member whose account is closed is never listed;
  - a confirm may turn `waiting` into `handover` with any listed member as heir;
  - `waiting` for a deck with a co-owner answers 422 `co_owner_must_inherit`; a `waiting` or `removed` deck without `acknowledged` answers 422 `not_acknowledged`;
  - a confirm whose deck set or allowed outcomes differ from the server's plan, or whose heir is no longer a live accepted member, answers 409 `deletion-changed`.
- [X] T027 [US2] [int] apps/api/test/account-close.int.test.ts (FR-006, FR-007, SC-003, SC-005):
  - after `POST /me/deletion` every session answers 401, the ingest token and push subscriptions are gone, pending invites sent and invite links stop, invites to the address and its magic links are cancelled, and the cookie is cleared;
  - the person leaves every member list; their card in a shared deck shows the "Member" placeholder;
  - a deck with a co-owner goes to the chosen heir (`deletion_choice`) or the default (`deletion_default`); a deck with only a reader goes to that reader when chosen (`deletion_choice`);
  - a close with a `waiting` or `removed` deck and no `acknowledged` answers 422 and writes nothing (FR-023);
  - the `account_deletions` row has `erase_after = closed_at + 7 days` and the counts;
  - the closing mail holds the reopen link and the erase date;
  - the mailer throws → 503 `/problems/unavailable`, the account is still live and nothing is written;
  - A hands a deck to B and closes; in B's deletion preview A is not in `members` and is not the default heir;
  - `account.delete · closed` is recorded, and `refused` with each reason: `platform_admin`, `changed`, `not_acknowledged`, `co_owner_must_inherit`;
  - their proposals stay until erasure;
  - the person keeps a hidden `owner` membership on handed-over and waiting decks (not in any member list while closed);
  - a deck with no other member is soft-deleted with `decks.deleted_at = users.deleted_at`, purged, and its public page answers 404.
- [X] T028 [P] [US2] [int] apps/api/test/account-reopen.int.test.ts (FR-020, FR-021):
  - a valid token reopens the account, signs the person in, restores profile, personal deck and memberships, and brings back no session, token or push subscription;
  - a deck handed over at close stays with the heir, and the person is back as its co-owner; on a waiting deck they are back as an `owner` member, and it still waits;
  - a solo deck soft-deleted at close is live again (and public again, if it was); a deck the person deleted before closing stays deleted;
  - a used, unknown, expired, erasing or erased token answers 410 `account-gone` (`account.reopen · refused · gone`);
  - a reopen racing the erase claim: exactly one wins (`account_deletions_end_chk`);
  - the per-IP limit answers 429.

- [X] T029 [US2] [int] apps/api/test/personal-data.int.test.ts (FR-014): every table in `information_schema` has a registry entry, and a table missing from it fails with its name
- [X] T030 [US2] [int] apps/api/test/account-erasure.int.test.ts (FR-008–FR-011, SC-004, SC-007), with an injected clock:
  - nothing is erased before `erase_after`;
  - after the run, the personal deck, its cards and images are gone, and so are the solo shared and communal decks soft-deleted at close;
  - only the decks taken offline at this close are hard-deleted; a deck handed over or waiting, and its media, are untouched;
  - cards in kept decks remain with `created_by` null;
  - the username is held;
  - a scan of every text and jsonb column of every table finds no address, name, username or user id of the person;
  - a rerun after a failure finishes the job; an overdue row records `overdue`.

### Implementation for User Story 2

- [X] T031 [US2] Closing, in apps/api/src/services/account.service.ts, account.events.ts and apps/api/src/repositories/account-deletions.repo.ts (D573, D574):
  - `preview(user)` computes the deck plan;
  - `close(user, confirm, requestId)` runs one transaction:
    - refuse a platform admin;
    - re-plan under lock and check the body against it: the same decks, `waiting` only without a co-owner (else 422 `co_owner_must_inherit`), `removed` only with no other member, each heir a live accepted member (else 409);
    - settle each deck through `decks.service.handOver` (`keepFormerOwner: true`, reason `deletion_default` when the heir is the default, else `deletion_choice`) or `startWaiting` (which keeps the former owner's `owner` membership); member and heir lists exclude closed accounts;
    - soft-delete each `removed` deck (`decks.deleted_at = now()`, the same instant as `users.deleted_at`);
    - set `users.deleted_at`;
    - insert the `account_deletions` row with `hashToken` of a `generateToken` undo token;
    - `revokeAllForUser`;
    - delete push subscriptions and ingest tokens;
    - cancel invites sent, invite links, invites to the address and magic links;
    - last, send the closing mail (`allowClosed: true`, idempotency key = deletion id); a send error rolls the transaction back and answers 503 `/problems/unavailable` (D573);
  - after commit: the hand-over mails and `purgeDeck`, and record `account.delete · closed`;
  - record every refusal as `account.delete · refused` with its reason (`platform_admin`, `changed`, `not_acknowledged`, `co_owner_must_inherit`);
  - wire it in apps/api/src/services/index.ts.
- [X] T032 [US2] Add the "Your Gobbit account is closed" mail to apps/api/src/mail/templates.ts and copy.ts (English, deckless): deck counts, the erase date and the "Reopen my account" link `/account/reopen?t=…` (token in the query, never the path). Add copy and template tests
- [X] T033 [US2] Closed-address guards (D572):
  - `users.repo.findClosedByEmail`;
  - `users.service.register` refuses with `AccountClosed`;
  - `auth.service.requestMagicLink` and `waitlist.service.join` drop the request;
  - in each case the existing generic answer is kept, and the T025 events are recorded.
  - Map `AccountClosed` in the invite, link-invite, waitlist-invite and Google callbacks to their existing invalid-link answer (`reason=closed` for Google).
- [X] T034 [US2] Add apps/api/src/mail/closed-address-mailer.ts, `createClosedAddressMailer(mailer, deps)`:
  - drops a send to a closed address, unless the call passes `allowClosed: true`, recording `mail.send · dropped · account_closed` with `emailHash` and template;
  - wraps the mailer once in apps/api/src/services/index.ts and once in apps/api/src/worker.ts;
  - add `allowClosed` to the mailer's send options in apps/api/src/mail/mailer.ts;
  - [unit] apps/api/src/mail/closed-address-mailer.test.ts.
- [X] T035 [US2] Add apps/api/src/routes/me-deletion.ts:
  - `GET /me/deletion` returns the preview;
  - `POST /me/deletion` answers 204 and clears the cookie, or 403 `/problems/platform-admin`, 503 `/problems/unavailable` (closing mail failed), 409 `/problems/deletion-changed`, 422 (with reason `not_acknowledged` or `co_owner_must_inherit` where they apply);
  - [unit] apps/api/src/routes/me-deletion.test.ts: the 422 reasons and a body without `acknowledged` when every deck is `handover`;
  - register the new problem types; run `pnpm api:openapi`.
- [X] T036 [US2] Undo in `account.service.reopen(token, ip, requestId)` and apps/api/src/routes/auth-reopen.ts (`POST /auth/reopen`, anonymous) (D575):
  - one atomic `UPDATE … SET undone_at = now(), undo_token_hash = null WHERE undo_token_hash = $1 AND undone_at IS NULL AND erasing_at IS NULL AND erased_at IS NULL AND erase_after > now()`;
  - restore the account's decks where `decks.deleted_at = users.deleted_at` (only those this close took offline), then clear `users.deleted_at`, which brings back the hidden `owner` memberships; `purgeDeck` the restored decks after commit;
  - sign the person in with `openSessionWith`;
  - any miss answers 410 `/problems/account-gone`;
  - per IP limit `MAGIC_LINK_PER_IP_PER_HOUR` (reused);
  - record `account.reopen · reopened | refused`;
  - run `pnpm api:openapi`.
- [X] T037 [P] [US2] Add the registry apps/api/src/privacy/personal-data.ts (D580): one entry per table in the schema, with fate (`export`, `erase`, `unlink`, `none`) and reason, matching data-model § Personal data classification
- [X] T038 [US2] Erasure: `account.service.erase(deletionId, jobId)` and apps/api/src/jobs/erase-accounts.ts (D571):
  - claim due rows by setting `erasing_at`;
  - hard-delete only the decks soft-deleted at this close (`decks.deleted_at = users.deleted_at`) and the personal deck; never a deck handed over or waiting;
  - delete media first (`media.deleteForDeck` for those decks only, the avatar by prefix);
  - then one transaction:
    - delete the person's proposed items;
    - delete `magic_links`, `deck_invites` and `waitlist_entries` by address;
    - null `ingest_jobs.raw` and `normalized` for their shares;
    - delete `rate_limit_counters` keys holding the user id;
    - insert a username hold with `released_by` null;
    - delete the `accounts` row;
    - set `erased_at`, the counts and `undo_token_hash = null`;
  - record `account.erase · erased`; a failure leaves `erased_at` null and records `failed`; a row a day past `erase_after` records `overdue`;
  - add the queue to apps/api/src/jobs/queues.ts and ensure-queues.ts, and schedule it with `ACCOUNT_ERASE_CRON` in apps/api/src/worker.ts;
  - [unit] apps/api/src/jobs/erase-accounts.test.ts.
- [X] T039 [US2] Add apps/web/src/settings/DeleteAccountPage.tsx and the route apps/web/src/routes/settings_.delete.tsx, copying `ProfilePage` / settings_.profile.tsx:
  - what goes and what stays, with a link to "Download my data";
  - the owned decks from `GET /me/deletion` as rows copying `MembersSection` rows, each saying plainly what will happen to it: goes to the heir; waits for the platform admins to choose an owner among its members; or goes offline now and is deleted when the undo window (`ACCOUNT_UNDO_DAYS` from `@gobbit/shared`) ends;
  - when any deck waits or goes offline under the current selection, an "I understand what happens to these decks" toggle (the house checkbox-as-toggle) above the delete button; the button stays disabled until it is on, and the confirm posts `acknowledged: true` (FR-023). The toggle follows the selection: choosing heirs for every waiting deck hides it unless a deck still goes offline, and changing the selection turns it off again;
  - a platform admin sees the blocked message and no delete button;
  - "Delete my account" opens a `Sheet` copying `DiscardChangesDialog`, with the safe action focused (D582);
  - confirm posts the plan; on 409, refetch and show the new plan; on 503, keep the page and say the mail could not be sent, try again; on 204, go to the signed-out screen;
  - disabled offline;
  - link it from the Your data section (T023);
  - [unit] apps/web/src/settings/DeleteAccountPage.test.tsx: the toggle appears only with a waiting or offline deck and gates the button;
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `ProfilePage` and `DiscardChangesDialog`.
- [X] T040 [US2] Add apps/web/src/account/ReopenScreen.tsx and the route apps/web/src/routes/account.reopen.tsx, copying `JoinScreen` (one message, one primary button):
  - the page never posts on load;
  - "Reopen my account" posts `/auth/reopen` with `t`; 204 lands in the app signed in; 410 says the account no longer exists;
  - [unit] apps/web/src/account/ReopenScreen.test.tsx.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `JoinScreen`.
- [X] T041 [US2] [e2e:smoke] e2e/tests/smoke/account-delete.spec.ts, the one journey:
  - B owns a shared deck where A is a member, and A writes a card in it (A owns no shared deck, so the delete screen has no deck rows);
  - A downloads the export, then deletes the account through the sheet;
  - B sees A's card with "Member" as creator;
  - A's old page shows the signed-out screen;
  - a sign-in link request for A's address answers as usual and the mailbox gets no new sign-in mail.
- [X] T042 [US2] [e2e:full] e2e/tests/full/account-undo.spec.ts:
  - A owns a deck with co-owner B; delete, open the reopen link from the mailbox, press "Reopen my account": A is signed in with profile and personal deck back, and is a co-owner of that deck again (still owned by B);
  - opening the link again says the account no longer exists;
  - a platform admin sees the blocked message;
  - offline, the delete button is disabled.

**Checkpoint**: an account can be closed, reopened and erased

---

## Phase 4: User Story 3 - Decks I own with other people (Priority: P1)

**Goal**: the delete screen lets the person pick which member takes each deck (a co-owner by default). A deck with members but no chosen heir waits for an owner and keeps working. Admins are mailed, see it at `/admin/decks`, and assign an owner or delete it.

**Independent Test**: a person owns a shared deck with a co-owner, one with only a reader, and one with no other member. Delete the account. The first belongs to the co-owner, the second waits and keeps working for its reader, the third is gone after erasure. An admin assigns the second to its reader (quickstart step 3).

### Tests for User Story 3

- [X] T043 [P] [US3] [int] apps/api/test/admin-decks.int.test.ts (FR-019):
  - `GET /admin/decks/waiting` lists waiting decks with member names and roles and no address; a non-admin gets the guard's answer;
  - `PUT /admin/decks/{id}/owner` makes an accepted member the owner (`admin` audit row, mail in the deck's language), and answers 422 `not_waiting` or `not_member`, each recorded as `deck.owner_change · refused`;
  - the closed former owner's hidden `owner` membership is not in the waiting list's members and cannot be assigned (422 `not_member`);
  - `DELETE /admin/decks/{id}` soft-deletes a waiting deck, purges it and deletes its media (`admin.deck_delete · deleted`), and answers 422 `not_waiting` otherwise.
- [X] T044 [P] [US3] [int] apps/api/test/waiting-deck.int.test.ts (FR-018):
  - a waiting deck still lists for its members, reads, searches, shows its members and sends a due reminder;
  - nobody passes `deck.delete` or `deck.handover`;
  - a public waiting deck stays public;
  - starting to wait mails every `PLATFORM_ADMINS` address (none configured: no mail, event still recorded) and records `deck.owner_waiting · started`;
  - the daily run records `deck.owner_waiting · still` with `waitingDays`.

### Implementation for User Story 3

- [X] T045 [US3] Add the "A deck needs an owner" mail (English: deck name, member count, link to `/admin/decks`) to apps/api/src/mail/templates.ts and copy.ts with tests. Send it to every `PLATFORM_ADMINS` address after the commit that starts a deck waiting (at close), and record `deck.owner_waiting · started` in decks.events.ts
- [X] T046 [US3] In the `erase-accounts` run (apps/api/src/jobs/erase-accounts.ts), record `deck.owner_waiting · still` with `deckId` and `waitingDays` for every waiting deck (D577)
- [X] T047 [US3] Admin routes in apps/api/src/routes/admin-decks.ts, behind the existing `/admin/*` guard, with the service in the existing admin-decks service and `decks.repo.listWaiting`:
  - `GET /admin/decks/waiting`;
  - `PUT /admin/decks/{id}/owner`, calling `handOver` with reason `admin`, `keepFormerOwner: false`; only a live accepted member of a live account can be assigned, and a refusal records `deck.owner_change · refused · not_waiting | not_member`;
  - `DELETE /admin/decks/{id}`, waiting decks only, recording `admin.deck_delete`;
  - run `pnpm api:openapi`.
- [X] T048 [US3] On apps/web/src/settings/DeleteAccountPage.tsx, add the heir select to each deck row with members, listing every member from `members` (co-owners first), copying the role `<select>` in apps/web/src/deck-admin/InviteForm.tsx, preset to the server's `heirUserId`; a deck without a co-owner (no member with role `owner`) also offers "No one — wait for an admin" (the default), which a deck with a co-owner never offers. Choosing a member makes the row `handover`. Rows for `waiting` and `removed` say what happens. Each change re-evaluates the T039 "I understand" toggle. Extend DeleteAccountPage.test.tsx. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `InviteForm`
- [X] T049 [US3] Add apps/web/src/admin/WaitingDecksScreen.tsx, a queries file and the route apps/web/src/routes/admin.decks.tsx, copying `WaitlistScreen` / `WaitlistRow`:
  - one row per waiting deck with its waiting time and a member select;
  - "Make owner" and "Delete deck" each confirm in a `Sheet`;
  - link it beside the waitlist admin entry;
  - [unit] apps/web/src/admin/WaitingDecksScreen.test.tsx.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `WaitlistScreen`.
- [X] T050 [US3] [e2e:full] e2e/tests/full/waiting-deck-admin.spec.ts:
  - A owns a deck with two co-owners, one with only reader C, and one with only reader D;
  - on the delete screen A picks the second co-owner as heir of the first deck and D as heir of the third, leaves the second waiting, turns on the acknowledgment and confirms;
  - the second co-owner owns the first deck and D owns the third;
  - the admin sees the second deck at `/admin/decks` and assigns C, who then owns it.

**Checkpoint**: no deletion takes a deck from its members (SC-007)

---

## Phase 5: User Story 4 - Hand a deck over (Priority: P2)

**Goal**: the deck's account owner chooses "Hand over this deck" in deck settings, picks an accepted member, reads the warning and confirms. The member owns the deck and is mailed; the former owner stays a co-owner.

**Independent Test**: as the owner of a shared deck with a co-owner and a reader, hand it over to the reader. The reader owns it and can delete it; the former owner is a co-owner who cannot (quickstart step 7).

### Tests for User Story 4

- [X] T051 [US4] [int] Extend apps/api/test/deck-handover.int.test.ts with route cases for `PUT /decks/{id}/owner`:
  - 204, then the former owner is a co-owner and the new owner gets the mail;
  - a co-owner answers 403 (`accountOwnerRequired('deck.handover')`), and a deck the caller cannot see answers 404;
  - 422 `personal_deck`, `not_member` and `self`;
  - `deck.owner_change` events for changed and refused.

### Implementation for User Story 4

- [X] T052 [US4] Add `PUT /decks/{id}/owner` to apps/api/src/routes/decks.ts with a service method that checks `deck.ownerAccountId === user.accountId` (else `accountOwnerRequired('deck.handover')`), then calls `handOver` with reason `owner` and `keepFormerOwner: true`. Run `pnpm api:openapi`
- [X] T053 [US4] Add apps/web/src/deck-admin/OwnershipSection.tsx in `DeckAdminScreen`, copying `MembersSection` plus a `Sheet`:
  - shown only to the account owner of a shared or communal deck;
  - a member select and "Hand over this deck", which opens a warning sheet (ownership, including deleting the deck, passes; only the new owner can hand it back) with the safe action focused;
  - `en` and `he` copy as a `Record<Language, T>`, names in `<bdi>`;
  - [unit] apps/web/src/deck-admin/OwnershipSection.test.tsx: not rendered for a co-owner or a personal deck.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `MembersSection`.
- [X] T054 [US4] [e2e:full] e2e/tests/full/deck-handover.spec.ts: the owner hands a deck to a reader, who then sees the Ownership section and the delete action, while the former owner sees neither

**Checkpoint**: all four stories work

---

## Phase 6: Close-out

**Purpose**: Keep the repository's docs and gates true

- [X] T055 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int && pnpm budget`
- [X] T056 e2e at the plan's tier: `@smoke` (`account-delete`) passes in CI's `e2e` job; the four `@full` specs pass with `pnpm test:e2e --grep @full`
- [X] T057 [P] Add docs/design/privacy.md:
  - the export, close, undo, erasure, waiting decks and the registry;
  - the runbook: waiting decks, overdue erasures, `pnpm job:run erase-accounts`;
  - the alert thresholds;
  - a "Deviations from the plan" list from implementation-notes.md.
- [X] T058 [P] docs/adr.md: ADR-093 (D570, D576, D577: close then erase; hand-over; waiting decks). docs/architecture.md: one index row and at most a line or two (keep it under 250 lines)
- [X] T059 [P] README.md: Settings → Your data, and `pnpm job:run erase-accounts`. No env var changes, so no `CHANGELOG.md` entry
- [X] T060 [P] CLAUDE.md: one ground rule for account deletion: closing only through `account.service`, erasure through the daily job, a nullable deck owner means waiting, the personal-data registry
- [X] T061 PLAN.md: link this spec under Phase 11.4, and tick the demo only once it has run on the deployed instance. In community-go-list.md, set E7b's state and add the progress log row
- [X] T062 Run quickstart.md validation
- [X] T063 `/speckit-converge` until it reports Converged

---

## Dependencies & Execution Order

- **Phase 0**: T000 is settled (2026-12-07); its answers are written into T013, T017–T019, T027, T028, T031, T036 and T038.
- **Foundational (Phase 1)**: blocks every story. T001–T003 → T004 → T005. T010 needs T003. T013 needs T004, T011 and T012.
- **US1**: needs only T006 (and T004 for its integration test). It is independent of the other stories.
- **US2**: needs Foundational. T031 needs T013. T038 needs T031 and T037.
- **US3**: needs US2's close (T031) and erasure (T038); its admin API (T043, T047) can start right after Foundational; T048 needs T039.
- **US4**: needs only Foundational (T013); it can run beside US2.
- **Close-out**: after all stories.

### Within Each Story

- Tests are written first and fail before the implementation.
- Order: schema → repository → service → route → `api:openapi` → web.
- Files shared across stories: apps/api/src/mail/templates.ts and copy.ts (T012, T032, T045), DeleteAccountPage.tsx (T039, T048) and erase-accounts.ts (T038, T046). Run these tasks one after another.

### Parallel Opportunities

- Phase 1: T001, T002, T006, T007, T008 and T011 together; then T009.
- US1: T015, T016, T018 and T022 together.
- US2: T025, T026, T028 and T037 together.
- US3: T043 and T044 together.
- US1 and US4 can run beside US2 once Foundational is done.

---

## Implementation Strategy

- **MVP**: Foundational + US1 (export). It ships on its own and gives people their copy first.
- **Next**: US2 + US3 together: deletion is not safe to ship without the deck rules (SC-007). The `@smoke` journey (T041) is the gate.
- **Then**: US4 (owner hand-over) and close-out.

## Notes

- [P] tasks = different files, no dependencies
- Log decisions the plan did not make, and deviations from it, in implementation-notes.md as you go
- Commit after each task or logical group (conventional commits, e.g. `feat(api): …`)

---

## Phase 7: Convergence

- [X] T064 In apps/api/src/services/admin-decks.service.ts, record who acted: add `actorId` to `admin.deck_delete` and `deck.owner_change` (the assignee stays as `userId`), extend the `DeckDecisions` types in decks.events.ts, and assert it in admin-decks.int.test.ts per Constitution VIII and the plan's Accountability table (partial)
- [X] T065 In `account.service.reopen`, record `account.reopen · refused · rate_limited` when the per-IP limit answers 429 (add the reason to `AccountDecisions`) and update the 429 case in account-reopen.int.test.ts to assert it, per Constitution VIII and the plan's Undo row (partial)
- [X] T066 Make `cancelInvites` in apps/api/src/repositories/account-deletions.repo.ts match D573 and FR-021: cancel only invites addressed to the closing person; verify with an int test that invites they sent already stop working through D531 (`inviterStillOwner`) and come back on undo. If D531 does not cover it, keep the extra behaviour and record it as a deviation in implementation-notes.md instead (contradicts, unrequested)
- [X] T067 Add the foreign-key check D580 calls for to apps/api/test/personal-data.int.test.ts: for every FK to `users` or `accounts`, the registry fate must agree with the `ON DELETE` rule (cascade = erase, set null = unlink); fix the entries it flags, starting with `reminders` (`dismissed_by` sets null, filed `none`) and `assets` (images are erased as well as unlinked) per FR-014 and D580 (partial)
- [X] T068 Add the missing fields to two decision events: `account.erase · erased` carries `decksRemoved` and `decksWaiting`, and `account.reopen · reopened` carries `deletionId`, per the plan's Accountability table; assert them in account-erasure.int.test.ts and account-reopen.int.test.ts (partial)
- [X] T069 Add `conflict` to the problem list of `changeOwnerRoute` in apps/api/src/routes/decks.ts so the 409 `/problems/personal-deck` is in the OpenAPI document, then run `pnpm api:openapi` per contracts/api.md (contradicts)
- [X] T070 Reword the platform-admin blocked message in apps/web/src/settings/DeleteAccountPage.tsx so it does not say "Hand the role over first" (no screen can do that): say the admin list is set in deployment config; update DeleteAccountPage.test.tsx per the spec's platform-admin edge case (contradicts)
- [X] T071 Fix the comment on `deckOwnerEmail` in apps/api/src/mail/templates.ts, which says deletion reasons carry no `handedBy` while `close` passes the closing person's display name; make the comment match what the code does, and keep the code as it is (contradicts)
- [X] T072 Record in specs/060-export-and-delete/implementation-notes.md that the eraser's under-lock re-check of a live owned deck (it starts waiting if it gained a member) is deliberate: it supports SC-007 and D571's rerun rule though no task names it (unrequested)
- [X] T073 [US2] [e2e:full] Extend e2e/tests/full/account-undo.spec.ts so the undo case also covers a solo deck taken offline at close coming back, per D583 (partial)
- [ ] T074 Run `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit`, the integration files T064 to T068 touch, and `pnpm api:openapi` (no drift), then `/speckit-converge` again until it reports Converged

---

## Phase 8: Review fixes

- [X] T075 Close cannot be doubled: in `account.service.close` lock the user row first and refuse if `deleted_at` is already set (idempotent answer, no second `account_deletions` row, no second mail); make `claimErase` also require that the user is still closed; add an int test in account-close.int.test.ts that fires two overlapping closes and then reopens and erases, proving the live account survives (data loss)
- [X] T076 Erase job lease and cap: `claimErase` skips a row whose `erasing_at` is recent (use a code constant in limits, no env var), and `listDue` is capped per run (for example 50) so a large day spreads over runs; add a unit/int test (scale)
- [X] T077 Export on very large accounts: replace the per-card `inArray(itemCategories.itemId, itemIds)` bind lists in account-export.repo.ts with a join or subquery on the same filter, and take the `bytes` count from the one serialised body instead of stringifying twice; add a test with more cards than a bind list allows (use a lowered chunk if needed) (scale)
- [X] T078 Add `Cache-Control: no-store` to `GET /me/export` like the sibling /me routes, with a route test (security)
- [X] T079 Export includes the person's own cards that are not yet revealed (a reminder they wrote): check `itemRevealedWhere` semantics for a creator in the sibling member reads and match them, so the export is not quietly incomplete; test it (correctness)
- [X] T080 Down migration 0040 refuses while `account_deletions` has open rows (`undone_at IS NULL AND erased_at IS NULL`) and does not delete erased users' username holds without saying so; extend the migrations int test (data loss on rollback)
- [X] T081 Record in implementation-notes.md the review points left as decided: the closing mail is sent inside the transaction by D573 (a failed send must abort the close; T075 removes the double-close hazard), the closed-address early return can be told apart by timing from an open address (same body, D22 not extended to timing), `sharesSent`/`invitesSent` list decks the person has since left, the `purgeDeck` dependency of the eraser and the member recheck in admin-decks are redundant but harmless, `deleteWaiting` runs media deletion after the soft delete (a failure is retried by hand), and the `LIKE` scan of `rate_limit_counters` once per erasure
- [X] T082 Run lint, format:check, typecheck, test:unit, the integration files T075 to T080 touch and `pnpm api:openapi` (no drift)
