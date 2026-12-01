# Contract: deck invites and the callback (055, PR 1)

Schemas live in `@gobbit/shared` (`schemas/membership.ts`). Errors are `application/problem+json`. Run `pnpm api:openapi` after the route changes.

## `POST /decks/{id}/invites` (changed response, D503, D509)

- **Request**: unchanged (`inviteCreateSchema`: `{ email, role }` | `{ username, role }`).
- **Behaviour**:
  - An address with an account, or a username, behaves as today: a pending membership whose `expires_at = now + MEMBER_INVITE_TTL_DAYS`.
  - An address with no account gets a `deck_invites` row (`expires_at = now + INVITE_TTL_DAYS`) and an invite mail whose magic link carries `deck_invite_id`. **No user is created.**
  - Re-inviting either kind updates the row (role, `invited_at`, `expires_at`) and expires its older unused links (D37).
- **201**: `{ member: Member }`, the pending row as `GET /members` lists it.
- **Errors**: unchanged (own address, already a member, personal deck: 409 problem types as today).

## `GET /decks/{id}/members` (changed rows, D509)

`memberSchema` changes:

| Field | Change |
|-------|--------|
| `userId` | `string \| null`. Null for an invite to an address with no account |
| `inviteId` | new, `string \| null`. Set only on address-invite rows |
| `expired` | new, `boolean`. Pending row past its `expires_at`; false on accepted rows |

- Address-invite rows:
  - `displayName` is `MEMBER_NAME` ("Member"), with no username or photo;
  - `email` is shown only to the inviter, and only when `invited_by_email` is set (D461, D462);
  - `initials` uses the fallback rules (`initialsFor`);
  - `acceptedAt` is null and `implicit` is false.
- Address-invite rows come after pending memberships, ordered by `invited_at`.

## `DELETE /decks/{id}/invites/{inviteId}` (new, D509)

- **Permission**: owners (`member.remove`, as cancelling a pending membership today).
- **Effect**: sets `cancelled_at` and `cancelled_by`, and expires the invite's unused magic links.
- **204**.
- **404**: unknown invite, another deck's invite, or an invite already converted or cancelled. The answer is the same in each case.

## `GET /auth/callback` (changed, D505, D506, D512)

| Link | Outcome |
|------|---------|
| `invite` + `deck_invite_id`, invite waiting | register if needed (`deck_invite`, actor = inviter), accept the membership the invite became, session, 302 `/d/{slug}` |
| `invite` + `deck_invite_id`, still open, account already exists (a registration raced the invite) | convert for the address (D504), then accept as below |
| `invite` + `deck_invite_id`, already converted | accept its `membership_id` as an existing account (second deck, FR-009) |
| `invite` + `membership_id`, past `memberships.expires_at` | 302 to the failure page, reason `expired` |
| `invite` + `deck_invite_id`, cancelled | failure page, reason `invite_gone` |
| `invite` + `deck_invite_id`, deck deleted | failure page, reason `invite_gone` |
| `invite` + `deck_invite_id`, expired | failure page, reason `expired` |
| link expired, invite re-sent after it | failure page, reason `replaced` |
| `sign_in`, unknown address, waiting invite(s) | register with the newest waiting invite as door, accept nothing, land on the personal deck (D512) |

- Every registering branch first takes the address lock (`pg_advisory_xact_lock` on the lowercased email), then locks the invite or membership row (D505). Two mails for one new address opened at once serialise, so neither deadlocks.
- Failure reasons gain `replaced`.
- Under waitlist-only registration, the failure page for an address with no account shows the waitlist offer (existing `closed` copy pattern). Nothing is created.

## `POST /auth/magic-link` (changed, D512)

An unknown address with a waiting deck invite, or an unexpired waitlist invite (after PR 2), gets a sign-in link in any `REGISTRATION_MODE`. The answer is unchanged (no enumeration).

## Registration (`users.service.register`, D504, D513)

- `reason` gains `link_invite` (052's link door).
- In the same transaction it:
  - converts the address's open `deck_invites` into pending memberships;
  - sets `registered_at` on the address's invited waitlist entry (PR 2).
