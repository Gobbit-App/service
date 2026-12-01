# Data model: One registration flow (055)

There are three migrations, one per PR (D517). Each has a hand-written down file in `packages/db/migrations/down/`.

## `deck_invites` (new, 0032) — an invite to an address with no account (D503)

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid PK | |
| `deck_id` | uuid FK `decks` on delete cascade | the cascade covers a hard delete only; decks are soft-deleted, so every invite query joins live decks |
| `email` | text not null | lowercased, as `users.email` |
| `role` | `member_role` not null | any role, owner included, as mail invites today |
| `invited_by` | uuid FK `users` on delete set null | |
| `invited_by_email` | boolean not null default false | the typed-address flag (D462) |
| `invited_at` | tstz not null default now() | reset on re-invite |
| `expires_at` | tstz not null | `invited_at + INVITE_TTL_DAYS` (a waitlist deck: `WAITLIST_INVITE_TTL_DAYS`) |
| `converted_at` | tstz | set by `register()` (D504) |
| `membership_id` | uuid FK `memberships` on delete set null | the pending membership it became; null if already a member |
| `cancelled_at` | tstz | |
| `cancelled_by` | uuid FK `users` on delete set null | |
| `created_at` / `updated_at` | tstz | |

- Unique `deck_invites_deck_email_live_uq` on `(deck_id, email)` where `converted_at is null and cancelled_at is null`, so there is one live invite per address per deck and a re-invite updates it.
- Index on `email` where `converted_at is null and cancelled_at is null` (conversion lookup, FR-007 request check).
- CHECK `deck_invites_email_lower`: `email = lower(email)`.
- CHECK `deck_invites_closed_once`: `converted_at is null or cancelled_at is null`.
- State, derived and never stored:
  - waiting: open and `expires_at > now()`;
  - expired: open and past `expires_at`;
  - converted;
  - cancelled.
  
  Open means not converted and not cancelled. There is no `expired` column (D516).

## `memberships` (0032)

| Column | Change |
|--------|--------|
| `expires_at` | new, tstz nullable. Set on invite and re-invite to an existing account (`now + MEMBER_INVITE_TTL_DAYS`), or copied from the converted invite (D507). Accept refuses past it. Null on accepted rows. |

- Backfill in 0032: `update memberships set expires_at = now() + interval '30 days' where accepted_at is null and deleted_at is null` (spec Assumptions, D506).
- No CHECK ties `expires_at` to `accepted_at`, because accepted rows keep the value they had.

## `magic_links` (0032, 0034)

| Column | Change |
|--------|--------|
| `deck_invite_id` | new (0032), uuid FK `deck_invites` on delete cascade |
| `waitlist_entry_id` | new (0034), uuid FK `waitlist_entries` on delete cascade |

- CHECK `magic_links_deck_invite_invite`: `deck_invite_id is null or purpose = 'invite'`.
- CHECK `magic_links_waitlist_sign_in`: `waitlist_entry_id is null or purpose = 'sign_in'`.
- An `invite` link carries `membership_id` (an existing account) or `deck_invite_id` (an address). Conversion sets `membership_id` on the invite's unused links (D533), so both are set after it. The callback reads `membership_id` when set, else `deck_invite_id`.

## `registration_reason` (0033, alone, D513)

`ALTER TYPE registration_reason ADD VALUE 'link_invite'`. The down file can't drop an enum value. It maps `link_invite` users back to `deck_invite` and recreates the type.

## `waitlist_entries` (0034)

| Column | Type | Notes |
|--------|------|-------|
| `invite_expires_at` | tstz | set with `invited_at`; renewed by resend |
| `deck_invite_id` | uuid FK `deck_invites` on delete set null | the deck that rides along (D510); null when there is no deck, the deck was skipped (`deckSkipped`), or an owner's re-invite detached it (D532) |
| `invite_mailed_at` | tstz | set after a successful send; null while invited = "not mailed" (FR-017) |
| `registered_at` | tstz | set by `register()` for an invited entry, any door (D511) |

- CHECK `waitlist_registered_is_invited`: `registered_at is null or status = 'invited'`.
- Legacy invited entries, whose accounts were made at invite time, get `invite_expires_at = invited_at + 7 days`.
  - `registered_at` is set from the first used magic link (`magic_links.used_at`) for that address, so only people who actually signed in count as registered.
  - Entries with no used link stay invited without `registered_at`, so they show as invited, not registered. This is approximate if their links were already pruned. Their accounts are left as they are (clarification 3).
- `user_id` stays. It is set when the entry registers (or links an existing account), not at invite time.

## State transitions

**Deck invite to an address** (`deck_invites`):

```text
waiting ──open mail (D505)──────────► converted → membership accepted
   │  ──register via other door (D504)► converted → membership pending (keeps expires_at)
   │  ──re-invite──► waiting (new role/expiry; older links expired)
   │  ──cancel────► cancelled
   └──time────────► expired ──re-invite──► waiting
```

Opening refuses, creating nothing, when the deck is deleted or the inviter can no longer invite (D531). Conversion skips rows on deleted decks and re-points the converted rows' unused links (D533).

**Invite to an existing account** (`memberships`, pending): waiting → accepted | removed (cancel) | expired (derived), and re-invite → waiting.

**Waitlist entry**: pending → confirmed → invited (no account; `invite_expires_at`, optional `deck_invite_id`) → registered (`registered_at`) | expired (derived; resend → invited) | removed (only before invited, as today).

## Validation rules

- A deck attached to a waitlist invite or cohort is live and `kind = 'communal'`. The role is `reader` or `editor`. The address has no account and is not a platform admin's (FR-014, D532, service).
- Cohort `size` is an integer from 1 to `WAITLIST_COHORT_MAX`. The server also caps it (FR-016).
- Invite refusals are unchanged: own address, already a member, personal deck.
