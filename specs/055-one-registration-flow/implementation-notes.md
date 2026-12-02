# Implementation notes: 055

## Deviations

- Migrations are `0033_deck_invites` and `0034_link_invite_reason` (`0032_deck_language` already existed); PR 2's will be `0035`.
- `consume()` takes the address lock before locking the link (D505 order differs).
- The callback redirect is `303`, not `302`.
- Cancelling an address invite answers `invite_gone` through a check in the failed-consume branch.
- `memberships.invite` POST always answers `201` (`created` is always true for address invites).
- `invite()` refusing the deck owner's account is recorded as `already_member`.
