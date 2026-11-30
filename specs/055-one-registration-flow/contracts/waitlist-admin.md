# Contract: waitlist invites with a deck, cohorts, admin decks (055, PRs 2–3)

All routes are platform-admin only (`createPlatformAdmins`, as `/admin/waitlist`). Schemas live in `@gobbit/shared` (`schemas/waitlist-admin.ts`).

## `GET /admin/decks` (new, PR 2, D515)

- **200**: `{ data: { id, name, slug }[] }`, the live communal decks sorted by name.
- Not paginated. Communal decks are few. `shortcut:` cap at 200; add a search when it outgrows that.

## `POST /admin/waitlist/{id}/invite` (changed, PR 2, D510)

- **Request** (new, optional body): `{ deckId?: uuid, role?: Exclude<MemberRole,'owner'> }`. `role` is required when `deckId` is set.
- **Behaviour**:
  - No account is created.
  - The entry becomes invited with `invite_expires_at`.
  - A deck is written as a `deck_invites` row, or as a pending membership when the address already has an account (`linked_existing`).
  - The mail is sent after commit, with a magic link carrying `waitlist_entry_id`. When the mail is sent, `invite_mailed_at` is set.
- **Resend** (same route on an invited entry): renews `invite_expires_at` and the deck invite's expiry, and keeps the deck and role. Body fields are ignored.
- **200**: `{ entry, mailSent }` (unchanged shape). `entry` gains `deck: { id, name } | null`, `role`, `inviteExpiresAt`, `inviteMailedAt` and `registeredAt`.
- **409**:
  - `/problems/waitlist-not-invitable` (as today);
  - `/problems/deck-not-communal` (deck missing, deleted, personal or shared);
  - `/problems/invite-role` (owner).

## `GET /admin/waitlist` (changed, PRs 2–3)

- `counts` gains `registered`: invited entries with `registered_at` (D511).
- The response gains `cohortMax` (PR 3), the operator's `WAITLIST_COHORT_MAX`.

## `POST /admin/waitlist/cohorts` (new, PR 3, D514)

- **Request**: `{ kind: WaitlistKind, size: int 1..WAITLIST_COHORT_MAX, deckId?: uuid, role?: Exclude<MemberRole,'owner'> }`.
- **Behaviour**:
  - One transaction picks `min(size, max)` of the oldest confirmed entries of `kind` with `FOR UPDATE SKIP LOCKED`, and runs the single-entry invite step for each.
  - After commit, the mails go out one at a time.
- **200**: `{ requested, invited, mailFailed, entries: AdminWaitlistEntry[] }`.
- **409**: deck and role refusals as above.
- **400**: size out of range.
- If nothing is confirmed, the answer is 200 with `invited: 0`. The UI disables Confirm when its preview is 0.

## Callback for a waitlist link (PR 2, D510)

| State | Outcome |
|-------|---------|
| entry invited, unexpired, no account | `register(email,'waitlist_invite', actor = invited_by)`, accept the converted deck membership if live, 302 `/d/{slug}`, else personal deck |
| entry invited, account exists | sign in, accept the deck membership if live |
| entry past `invite_expires_at` | failure page, reason `expired`, nothing created |
| entry removed | failure page, reason `invite_gone` |
