# Contract: waitlist invites with a deck, cohorts, admin decks (055, PRs 2–3)

All routes are platform-admin only (`createPlatformAdmins`, as `/admin/waitlist`). Schemas live in `@gobbit/shared` (`schemas/waitlist-admin.ts`).

## `GET /admin/decks` (new, PR 2, D515)

- **200**: `{ data: { id, name, slug }[] }`, the live communal decks sorted by name.
- Not paginated. Communal decks are few. `shortcut:` cap at 200; add a search when it outgrows that.

## `POST /admin/waitlist/{id}/invite` (changed, PR 2, D510)

- **Request** (new, optional body): `{ deckId?: uuid, role?: 'reader' | 'editor' }` (D519). `role` is required when `deckId` is set.
- **Behaviour**:
  - No account is created.
  - The entry becomes invited with `invite_expires_at`.
  - A deck is written as a `deck_invites` row with `invited_by` = the admin, only when the address has no account and is not a platform admin's (D519). The deck's owners see it in the members list as a pending invite they can cancel.
  - The mail is sent after commit, with a magic link carrying `waitlist_entry_id`. When the mail is sent, `invite_mailed_at` is set.
- **Resend** (same route on an invited entry): sets the entry's `invited_by` to the resending admin (D518), renews `invite_expires_at` and, while it is open, the deck invite's expiry, and keeps the deck and role. A deck invite the owner cancelled is not renewed. Body fields are ignored.
- `entry.deck` is set only while the entry's deck invite is open or converted, never for a cancelled one.
- **200**: `{ entry, mailSent }` (unchanged shape). `entry` gains `deck: { id, name } | null`, `role`, `inviteExpiresAt`, `inviteMailedAt` and `registeredAt`.
- The 200 also gains `deckSkipped: 'already_invited' | 'already_member' | 'account_exists' | 'admin_address' | null`. When the address already has an open invite or membership on that deck, already has an account, or is a platform admin's, no ride-along is written, `entry.deck` is null, and the admin UI says why (D510, D519).
- An owner's re-invite of a ride-along row makes it the owner's invite and detaches it from the entry (`deck_invite_id` null, D519).
- **409**:
  - `/problems/waitlist-not-invitable` (as today);
  - `/problems/deck-not-communal` (deck missing, deleted, personal or shared);
  - `/problems/invite-role` (any role but reader or editor).

## `GET /admin/waitlist` (changed, PRs 2–3)

- `counts` gains `registered`: invited entries with `registered_at` (D511).
- The response gains `cohortMax` (PR 3), the operator's `WAITLIST_COHORT_MAX`.

## `POST /admin/waitlist/cohorts` (new, PR 3, D514)

- **Request**: `{ kind: WaitlistKind, size: int 1..WAITLIST_COHORT_MAX, deckId?: uuid, role?: 'reader' | 'editor' }`.
- **Behaviour**:
  - One transaction picks `min(size, max)` of the oldest confirmed entries of `kind` with `FOR UPDATE SKIP LOCKED`, and runs the single-entry invite step for each.
  - After commit, the mails go out one at a time.
- **200**: `{ requested, invited, mailFailed, deckSkipped, entries: AdminWaitlistEntry[] }`. `deckSkipped` counts the entries whose deck was skipped, as for a single invite.
- **409**: deck and role refusals as above.
- **400**: size out of range.
- If nothing is confirmed, the answer is 200 with `invited: 0`. The UI disables Confirm when its preview is 0.

## Callback for a waitlist link (PR 2, D510)

The callback takes the address lock first, then locks the entry (D505, D510).

| State | Outcome |
|-------|---------|
| entry invited, unexpired, its admin is a live user and still a platform admin (D518), no account | `register(email,'waitlist_invite', actor = invited_by)`, accept the ride-along's membership if live, 302 `/d/{slug}`, else personal deck |
| entry invited, account exists (registered first through a sign-in link, D512) | sign in, accept the ride-along's membership (`membership_id` of `deck_invite_id`) if live; an entry with no ride-along lands on the personal deck |
| entry's admin deleted or no longer a platform admin (D518) | failure page, reason `invite_gone` (event reason `inviter_gone`), nothing created |
| entry past `invite_expires_at` | failure page, reason `expired`, nothing created |
| entry removed | failure page, reason `invite_gone` |
