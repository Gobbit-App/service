# Implementation notes: 060 export and delete

## T010: nullable `decks.ownerAccountId` (D577)

Changed queries and types:

- `access/authorize.ts` (`resolveRole`, `authorize`) and `access/inviter.ts` (`inviterStillOwner`): the deck's `ownerAccountId` is `string | null`. A waiting deck never equals a user's account, so nobody gets the implicit owner role; only accepted live memberships count.
- `repositories/decks.repo.ts` `listForUser`: `ne(owner, account)` is NULL for a waiting deck and would drop it from every member's list; now `owner is null or owner <> account`. `listByOwner` / `findDefaultForAccount` keep the equality (a waiting deck has no owner account).
- `repositories/memberships.repo.ts` `updateRole` (`guardLastOwner` count): joins `users` and excludes closed accounts (`users.deleted_at`), so a closed former owner's hidden `owner` membership is not counted; the row lock is limited to the memberships table (`for update of`).
- `services/memberships.service.ts` `list` and the `guardLastOwner` flag: `listByAccount` is skipped when the deck has no owner account. `memberships.listByDeck` already excludes closed users.
- `repositories/invite-links.repo.ts` `creatorIsOwner` and `accept`: no change; `users.account_id = NULL` falls through to the accepted-owner-membership check, and the creator must be live.
- `repositories/reminders.repo.ts` `deckMembers`: no change; the inner join to the owner account yields no implicit owners for a waiting deck, and member rows already exclude closed users.
- `repositories/profile.repo.ts` `sharesDeckWith`: no change (null comparison is false, membership arm still works).
- Public deck, sitemap, notifications and `/admin/decks` (`listLiveCommunal`) never join through the owner account; no change.
- `lib/mappers.ts` / `@gobbit/shared` `deckSchema.ownerAccountId` is nullable; api-client regenerated (`pnpm api:openapi`). The web only reads it in a test fixture.
- `username_holds.released_by` is nullable (`set null`): `profile.repo`/`profile.service` `activeHold` types updated; a held name with no releaser is held for everyone.
- Test fixtures `mappers.test.ts`, `resolve-deck.test.ts` gain `ownerWaitingSince: null`.

## Migration 0040

- Numbered `0040_account_deletion` because main already has `0039_mail_sends`.
- The down file deletes `username_holds` rows whose `released_by` is null so `SET NOT NULL` can be restored (not in the task text; no test covers that deletion).
- "You now own a deck" mail is sent with `kind: 'other'` (no new mail kind added).

## Export repository (T019)

- `repositories/account-export.repo.ts` is not named in the plan. It holds the read-only queries for `GET /me/export`; it returns raw rows (image public ids, user agents, survey choice indexes, source kind) and the export service (T020) shapes them.
- Cards, favorites on others' cards, event mutes and survey answers are read per deck with that deck's role through `itemHasVisibleCategory`, `itemRevealedWhere` and `visibleCategoriesWhere` (grouped by role in `byRole`).
- `invitesSent` merges `deck_invites` and typed-address memberships (`invited_by_email`); invite links are not read.

## Deviations

- `settings.smartShare` is dropped from the export: the 050 guard (`apps/api/scripts/openapi.test.ts`) forbids a `smartShare` property anywhere in OpenAPI, and smart share is operator-set and never shown by the API (050 FR-002). `contracts/export-format.md` is updated.

## Reopen (T036)

- Slug collision (decided in T028): a solo deck soft-deleted at close can find its slug taken by a live deck when the undo runs. `reopenUser` restores it under the first free `<slug>-2`, `-3`, ... instead of failing the undo (a 500 would lose the person's whole account over a URL); the deck keeps everything else. Public links to the old slug are not kept. Two undos racing for the same slug are not guarded (the unique index would fail one with a 500); that needs two different people to act within the same moment.
- Undo uses its own rate key `rateKeys.reopenIp` with the `MAGIC_LINK_PER_IP_PER_HOUR` value, so retries do not use up sign-in quota.

## Hand-over and admin routes (T047, T052)

- `PUT /decks/{id}/owner` answers a co-owner with `accountOwnerRequired('deck.delete')`: `deck.handover` is not a `Permission` value and D576 keeps it out of the `can()` matrix, so the 403 names the account-owner right it shares with delete.
- `decks.repo.listWaitingWithMembers()` serves both the admin list and the daily `deck.owner_waiting · still` run (task text called it `listWaiting`).
- The admin-decks service did not exist (only a repo); `createAdminDecksService` was added and wired as `adminDecks`.
- The "A deck needs an owner" mail and `deck.owner_waiting · started` are sent from `account.service` after commit at close and at erasure, via `announceWaiting`.

## Review needed

- The `he` copy for the Ownership section and its sheet (`deck-admin/OwnershipSection.tsx`) was written without a native review; a Hebrew speaker should read it before release.

## T054

- The web app has no delete-deck control (the only delete UI is the account delete page), so `deck-handover.spec.ts` checks the delete action through the API: 403 for the former owner, 204 for the new owner.
- A personal deck answers `PUT /decks/{id}/owner` with 409 `/problems/personal-deck` (contracts/api.md aligned to the service).

## E2E baseline (T056)

Full local run on the branch: 259 passed, 8 failed (6.4 min). Every @smoke spec and the four 060 @full specs (export, account-undo, waiting-deck-admin, deck-handover) pass. The failing specs fail identically on a clean checkout of main at 5b10f2b (same specs, run alone): card-actions contrast (light and dark), composer keyboard chooser (D301), own-deck-note, profile "a seen avatar still renders from the offline cache", waitlist-admin (two invited-entry landings). They are pre-existing and not caused by 060; they need their own fix.

## Eraser re-check (T072)

- The eraser's under-lock re-check of a live owned deck (it starts waiting if the deck gained a member since the plan was made) is deliberate: it supports SC-007 and D571's rerun rule, though no task names it.

## cancelInvites scope (T066)

- `cancelInvites` still also cancels invites the closing person sent, not only those addressed to them (D573, FR-021). D531 (`inviterStillOwner`) already stops typed invites and invite links from a closed inviter, but a cancelled row stays cancelled on undo while D531 alone would let them work again, and the pending-membership and magic-link paths are not all covered by it. Kept as a deliberate deviation: a closed person's outstanding invites do not come back on undo; they send them again.

## Review points left as decided (T081)

- The closing mail is sent inside the close transaction by D573: a failed send must abort the close, because the undo token exists only in that mail. T075 removes the double-close hazard that a slow send made likely (the user row is locked first, a second overlapping close sees the closed user and does nothing).
- `requestMagicLink` answers a closed address with the same body as any other address but returns before the mail send, so response time can tell them apart. D22 (no enumeration) is kept for the body only, not for timing.
- `sharesSent` and `invitesSent` in the export list decks the person has since left, and a removed member's invites show as `cancelled`. Harmless: they describe what the person did.
- The optional `purgeDeck` dependency of the eraser and the member re-check in `admin-decks.service` repeat checks made elsewhere. Redundant but harmless; left to keep each service safe on its own.
- `deleteWaiting` runs media deletion after the soft delete. If the media call throws the request answers 500 and a retry finds the deck gone; the orphaned images are picked up by `media-sweep` (ADR-054).
- `rate_limit_counters` is scanned with `LIKE` once per erasure. The table is small (hourly windows) and erasure is daily; revisit if counters grow.
- A failed erase now waits up to `ACCOUNT_ERASE_LEASE_MINUTES` (60) before it is retried; the job runs daily, so no run is lost.
- The overdue alert listing is capped by `ACCOUNT_ERASE_BATCH` (50) per run.
- The export integration test creates 66,000 cards to prove the query does not hit the bind-parameter limit; it adds about 30 s to the integration run.
