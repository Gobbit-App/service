# Data model: Self-serve export and delete (060)

One migration, `0039_account_deletion` (take the next free number at implement time), with a hand-written `down/0039_account_deletion.down.sql`. It is round-trip tested in `packages/db/test/migrations.int.test.ts`, and that file's hardcoded rollback chain gains a step.

## New table `account_deletions` (D570, D571, D575)

One row per confirmed deletion. It holds no identifying data, so it survives erasure as the record of the decision.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | logged as `deletionId` |
| `user_id` | uuid null → `users.id` `ON DELETE SET NULL` | null after erasure |
| `closed_at` | timestamptz not null default now() | |
| `erase_after` | timestamptz not null | `closed_at + ACCOUNT_UNDO_DAYS` (7, code constant) |
| `undo_token_hash` | text null, unique | `hashToken(token)`; cleared at erasure |
| `undone_at` | timestamptz null | set by `POST /auth/reopen` |
| `erasing_at` | timestamptz null | set when the erase job claims the row |
| `erased_at` | timestamptz null | |
| `decks_handed_over` | smallint not null default 0 | at close |
| `decks_waiting` | smallint not null default 0 | at close |
| `decks_removed` | smallint not null default 0 | at close (taken offline then, hard-deleted at erasure) |

- CHECK `account_deletions_window_chk`: `erase_after > closed_at`.
- CHECK `account_deletions_end_chk`: `undone_at IS NULL OR (erasing_at IS NULL AND erased_at IS NULL)`. Undo and erasure exclude each other.
- Partial index `account_deletions_due_idx` on `(erase_after) WHERE undone_at IS NULL AND erased_at IS NULL`.
- State: `closed` (no end column set) → `undone` (`undone_at`) | `erasing` (`erasing_at`) → `erased` (`erased_at`).

## New table `deck_owner_changes` (D576, D577)

An append-only audit row for every change of a deck's owner, written in the same transaction as the change.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `deck_id` | uuid null → `decks.id` `ON DELETE SET NULL` | outlives the deck |
| `from_user_id` | uuid null → `users.id` `ON DELETE SET NULL` | null when the deck was waiting |
| `to_user_id` | uuid null → `users.id` `ON DELETE SET NULL` | null for `waiting` |
| `actor_user_id` | uuid null → `users.id` `ON DELETE SET NULL` | the owner, the deleting person or the admin |
| `reason` | text not null, CHECK in (`owner`, `deletion_default`, `deletion_choice`, `admin`, `waiting`) | |
| `deletion_id` | uuid null → `account_deletions.id` `ON DELETE SET NULL` | set on deletion reasons |
| `request_id` | text null | or the job id |
| `created_at` | timestamptz not null default now() | |

- Trigger `deck_owner_changes_to_guard` (`BEFORE INSERT`): `(reason = 'waiting') = (to_user_id IS NULL)`. It is a trigger, not a CHECK, because a later `SET NULL` from an erasure must not violate it.
- Index `(deck_id, created_at)`.

## Changed: `decks` (D577)

- `owner_account_id` becomes **nullable** (FK still `ON DELETE CASCADE`).
- New `owner_waiting_since timestamptz null`.
- CHECK `decks_waiting_chk`: `(owner_account_id IS NULL) = (owner_waiting_since IS NOT NULL)`.
- CHECK `decks_personal_owned_chk`: `kind <> 'personal' OR owner_account_id IS NOT NULL`.
- Partial index `decks_waiting_idx` on `(owner_waiting_since) WHERE owner_waiting_since IS NOT NULL AND deleted_at IS NULL`.
- The down file refuses to run while any deck is waiting (`RAISE`), then restores NOT NULL.

## Changed: `username_holds` (D571)

- `released_by` FK: `ON DELETE CASCADE` → `ON DELETE SET NULL`, and it becomes nullable.
- `users_username_hold_guard_fn()`: `released_by <> NEW.id` → `released_by IS DISTINCT FROM NEW.id`, so a hold left by an erased person refuses everyone until `hold_until`.

## Unchanged, relied on

- `users.deleted_at` means closed (D570). `users_email_active_uq` is partial, and `users_username_lower_uq` is not, so the username stays taken during the window.
- `memberships_reject_owner_account` (0005) fires on membership insert and update only. The hand-over order in D576 follows from it.
- `survey_responses_once_uq (item_id, user_id)`: nulls are distinct (default), so several erased respondents on one survey do not collide.
- FK rules listed in [research.md D570](research.md) decide what the account delete cascades or unlinks.

## Personal data classification (FR-014, D580)

The registry in `apps/api/src/privacy/personal-data.ts` lists every table. The person-related ones:

| Table | Fate | Why |
| --- | --- | --- |
| `users`, `accounts` | export, erase | the person |
| `sessions`, `push_subscriptions`, `ingest_tokens`, `google_identities` | export (described), erase | credentials: described only, never the secret |
| `memberships` | export, erase | their roles |
| `favorites`, `event_mutes` | export, erase | their choices |
| `analytics_consent_events` | export, erase | consent history |
| `notification_deliveries` | erase | delivery bookkeeping, no content |
| `username_holds` | erase (released_by → null) | the hold must outlive the person |
| `items` (`created_by`) | export, unlink | the deck's content stays (FR-009); proposals are deleted |
| `item_events` (`actor_user_id`) | unlink | the deck's history; field names only |
| `ingest_jobs` (`user_id`, `reviewed_by`) | export (sent), unlink; `raw`/`normalized` nulled at erasure | review history; a share can hold the sender's address |
| `search_queries` | export, unlink | the search log stays for ranking review |
| `llm_calls` | unlink | spend accounting |
| `survey_responses` | export, unlink | results stay counted (056) |
| `profile_events` | unlink | field names only |
| `assets` (`owner_user_id`, `uploaded_by`) | unlink; avatar and personal-deck images deleted | images in kept decks belong to the deck |
| `deck_invites`, `deck_invite_links`, `memberships.invited_by` | export (address invites sent; not invite links), unlink; rows with the address deleted | invites sent stay in deck history |
| `magic_links` | erase (by address) | address and IP, no FK |
| `waitlist_entries` | erase (by address) | address, no FK |
| `waitlist_events` | unlink | `entry_id` only |
| `rate_limit_counters` | erase (keys with the user id); others expire | keys hold user ids, IPs and email hashes; old windows pruned |
| `account_deletions`, `deck_owner_changes` | unlink | the audit record; ids only |
