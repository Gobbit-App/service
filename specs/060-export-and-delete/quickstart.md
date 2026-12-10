# Quickstart: validate export and delete (060)

## Prerequisites

- Docker, pnpm, a `.env` with `PLATFORM_ADMINS` set to one test address.
- `pnpm db:migrate` (0040_account_deletion applied); `pnpm dev`.

## Automated

```bash
pnpm test:unit
pnpm test:int -- account- waiting-deck personal-data deck-handover admin-decks
pnpm test:e2e -- --grep @smoke          # includes account-delete
pnpm test:e2e -- tests/full/account-undo.spec.ts tests/full/deck-handover.spec.ts tests/full/waiting-deck-admin.spec.ts tests/full/export.spec.ts
```

## Manual scenarios

1. **Export (Story 1)**:
   - Sign in as A, make two cards in the personal deck and one in a shared deck.
   - In Settings → Your data, press "Download my data".
   - Expect a `gobbit-export-<date>.json` matching [export-format.md](contracts/export-format.md), with no other member's name and no token values.
   - Press it twice more within the same clock hour: the third answers "Try again later".
2. **Delete with hand-over (Stories 2 and 3)**:
   - A owns a shared deck where B is a co-owner and C a reader.
   - Settings → "Delete my account" (page `/settings/delete`, header "Delete account") lists the deck as "Goes to B".
   - Confirm in the sheet. A is signed out, and the mail (locally the console mailer logs it in the `pnpm dev` output, `MAIL_PROVIDER=console`) has "Your Gobbit account is closed".
   - B sees deck settings with the owner powers. C still reads A's cards, shown as "Member".
3. **Waiting deck (Story 3)**:
   - A owns a deck with only reader C, and a deck with no other member. The heir select "New owner of <deck>" offers C and, for a deck without a co-owner, "No one — wait for an admin"; A leaves it on that.
   - The confirm stays disabled until A turns on "I understand what happens to these decks" (one deck waits for an admin, the other goes offline now and is deleted after 7 days).
   - A deletes the account. The solo deck is gone from its public page.
   - The admin mail arrives. `/admin/decks` lists the deck.
   - Assign C: C becomes the owner and receives the mail "You now own <deck> on Gobbit".
4. **Closed address**: during the window, request a sign-in link for A's address. `POST /auth/magic-link` answers 200 as for any address (the waitlist join answers 202), and no mail arrives.
5. **Undo (FR-020)**:
   - Open the reopen link from the closing mail and press "Reopen my account".
   - A is signed in with their profile and personal deck back. The handed-over deck stays with B, and A is its co-owner again. A is also a co-owner again on step 3's deck (still waiting, or owned by C if assigned), and the solo deck is back.
   - Opening the link again says the account no longer exists.
6. **Erasure**:
   - Delete D's account.
   - `UPDATE account_deletions SET erase_after = now() WHERE …` (local DB only), then `pnpm job:run erase-accounts`.
   - D's address appears nowhere: run the query from `account-erasure.int.test.ts` or `psql` grep. D's username is held.
7. **Hand-over (Story 4)**:
   - As a deck's account owner, open deck settings → Ownership, choose a member and confirm.
   - The new owner gets the mail. You are now a co-owner and cannot delete the deck.
8. **Platform admin**: deleting the admin account shows the blocked message and no delete button.
