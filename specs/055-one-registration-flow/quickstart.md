# Quickstart: validating 055

Prerequisites: Docker, `pnpm install`, local `.env` with `SEED_OWNER_EMAIL`, `REGISTRATION_MODE=waitlist` (the default). The local mailbox is used by `pnpm dev` and e2e.

## Automated

```bash
pnpm typecheck && pnpm test:unit
pnpm test:int                    # registration-gate, deck-invites (new), invites, admin-waitlist, waitlist-cohort (new) int suites
pnpm test:e2e --grep @smoke      # members.spec: new address invited by mail registers on opening
pnpm test:e2e --grep @full       # waitlist-admin.spec: cohort with a deck; registration-gate.spec
```

## By hand (`pnpm dev`, `pnpm db:migrate`)

1. **No account before opening (US1, FR-001)**: as an owner, invite `new1@example.test` to a shared deck.
   - `select count(*) from users where email = 'new1@example.test'` returns 0.
   - Settings → Members shows the invite as pending.
2. **Opening registers (US1 · 2)**: open the mail from the local mailbox. The app lands on the deck with the 053 welcome, after the consent question. `users.registered_via = 'deck_invite'` and `registered_by` is the owner.
3. **Expired (US1 · 3)**: invite `new2@example.test`, then `update deck_invites set expires_at = now() - interval '1 minute' where email = 'new2@example.test'`.
   - Opening the mail shows the expired page and creates no user.
   - The members list shows the row as expired.
4. **Cancelled (US1 · 4)**: invite `new3@…`, cancel it in Members, then open the mail. The "no longer valid" page shows and no user exists.
5. **Existing account TTL (US1 · 5)**: invite a registered user. `memberships.expires_at` is about 30 days ahead.
6. **Sign-in link through a waiting invite (US1 · 6, FR-007)**: invite `new4@…` to two decks. From `/sign-in` ask for a link for `new4@…`.
   - A sign-in mail arrives, not the waitlist mail.
   - Opening it lands on the personal deck. Both decks show as pending invites. `registered_via = 'deck_invite'`.
7. **Two decks, either order (FR-009)**: invite `new5@…` to decks A and B, then open B's mail and then A's. There is one user, member of both.
8. **Waitlist with a deck (US2 · 3, PR 2)**: join the waitlist as `wl1@…` and confirm. As admin, invite the row with the communal deck as reader.
   - No user exists.
   - Opening the mail lands on the deck. `registered_via = 'waitlist_invite'`. The entry shows Registered.
9. **Cohort (US2, PR 3)**: create 5 confirmed `community` entries. Choose kind Community, size 3, the communal deck and reader.
   - The preview says 3.
   - After Confirm, the 3 oldest are invited with 3 mails, and no users exist.
   - Attaching a shared deck is refused.

## Operator queries (runbook, D516)

```sql
-- deck invites to addresses that expired unopened in the last 7 days
select count(*) from deck_invites
where converted_at is null and cancelled_at is null
  and expires_at between now() - interval '7 days' and now();
-- waitlist invites that expired unregistered
select count(*) from waitlist_entries
where status = 'invited' and registered_at is null and invite_expires_at < now();
```

Invites renewed after they expired leave these counts. Add the `resent` decision events with `wasExpired: true` (`deck_invite.send`, `waitlist.admin`) from the logs.
