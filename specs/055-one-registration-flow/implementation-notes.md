# Implementation notes: 055

## Deviations

- Migrations are `0033_deck_invites` and `0034_link_invite_reason` (`0032_deck_language` already existed); PR 2's will be `0035`.
- `consume()` takes the address lock before locking the link (D505 order differs).
- The callback redirect is `303`, not `302`.
- Cancelling an address invite answers `invite_gone` through a check in the failed-consume branch.
- `memberships.invite` POST always answers `201` (`created` is always true for address invites).
- `invite()` refusing the deck owner's account is recorded as `already_member`.

### PR 2

- Migration is `0035_waitlist_invite_deck` (the task text said 0034).
- Role validation: the invite body schema accepts any member role (strict, `role` required with `deckId`); the service answers 409 `/problems/invite-role` for owner or maintainer, as the contract says.
- A link the person asked for is told from the admin-mailed one by `magic_links.requested_ip` being null (`shortcut:` comment in `auth.service.ts`).
- The optional invite body is parsed by a middleware that drops the content-type on a blank body.
- Ride-along rows have `invited_by_email = false`, so owners never see the address.
