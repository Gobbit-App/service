# Export and account deletion (060)

Plan: [`specs/060-export-and-delete`](../../specs/060-export-and-delete/plan.md) · Decisions D570–D584 ·
[ADR-093](../adr.md)

A member downloads everything Gobbit holds about them (Profile → Your data) and can delete their
account. Deleting **closes** the account at once and a daily job **erases** it after the undo window.
Deck ownership moves, or waits, instead of vanishing.

## Export (D579)

`GET /me/export` returns one JSON document, built in one request and parsed with `accountExportSchema`
(`@gobbit/shared/account-export`, `format: 'gobbit-account-export'`, `version: 1`) before it is sent, so a
field outside the allow-list cannot leak. Field list: `specs/060-export-and-delete/contracts/export-format.md`.

- Cards are the live ones the person created and can still see: read per deck with that deck's role
  (`visibleCategoriesWhere`, `itemRevealedWhere`). Proposals they made are included; the personal deck in full.
- Images are delivery URLs, never embedded. No other member appears (no creator, inviter or reviewer names); invites
  they sent carry deck, role, state and dates, no address. Devices, tokens and Google identities are descriptions.
- `devices.password` (065) is `{ setAt, changedAt }` or null: the member learns a password exists; the stored hash is never
  exported. `password_credentials` is `export`, `erase` in the registry: it stays with a closed account through the undo
  window (undo brings it back; sign-in refuses a closed account) and goes by FK cascade at erasure. The privacy
  notice names this stored protected form of the password.
- `secondStep` (072) is dates only: the authenticator app, passkeys, recovery codes and remembered devices. The sealed key,
  hashes and credential ids are never selected. The five tables are classified in the registry (`passkey_challenges` is
  erase only). Methods stay with a closed account through the undo window and go by FK cascade at erasure; closing
  ends sessions and forgets remembered devices.
- `reactions` (066) lists the person's Likes and Useful marks (deck, card title, kind) on cards they can still read, their own cards included.
- `reportsMade` (064) lists the person's own card reports: card id, deck slug, reason, note, state, created and closed
  times. Visitor reports are linked to nobody. Erasure nulls the reporter and closer of a report; curators then see
  "Former member".
- `EXPORT_PER_HOUR` (2, code constant in `@gobbit/shared/limits.ts`): over it answers 429, `me.export · refused · limited`.
- The web saves it as `gobbit-export-YYYY-MM-DD.json` through a Blob and `<a download>`; the button is disabled offline.

## Close (D570, D573, D574)

`GET /me/deletion` shows the server's plan: each live shared or communal deck the account owns, its default
outcome and its members (any accepted member can be the heir). `POST /me/deletion` must match that plan, else
409 `deletion-changed`. In one transaction `account.service.close`:

1. refuses a platform admin (403 `platform-admin`), and for an account that owns a non-personal deck requires a recent
   [second step](auth.md#second-step-072-adr-104) (403 `second-step-required`);
2. settles owned decks: **handover** (a co-owner takes it; a deck with a co-owner must be handed over), **waiting**
   (other members but no co-owner: no owner until an admin assigns one) or **removed** (no other member: soft-deleted,
   back on undo, hard-deleted at erasure). Waiting and removed need `acknowledged: true` (422 `not_acknowledged`);
3. sets `users.deleted_at`, which every member read already honours;
4. ends sessions; deletes push subscriptions and ingest tokens (they do not return on undo); cancels pending invites to
   the address and deletes unused magic links;
5. inserts `account_deletions` (undo token hash, `erase_after`) and sends the closing mail, **inside** the transaction.
   The undo token exists only in that mail, so a send failure rolls the close back and answers 503.

Cards keep showing "Member" during the window: `member-summaries` leaves closed users out of its map.
A closed address cannot register (`AccountClosed`), request a link or join the waitlist (quiet drops, same answers),
and the mailer decorator drops every other mail to it (`mail.send · dropped · account_closed`) (D572).

## Undo (D575)

The mail links to `/account/reopen?t=<token>` (query, never path). The page's button sends `POST /auth/reopen`,
which claims the `account_deletions` row atomically against erasure, restores the solo decks this close took offline,
clears `deleted_at` (the hidden `owner` memberships on handed-over and waiting decks come back), and opens a session.
Every miss answers 410 `account-gone`. Rate-limited per IP with `MAGIC_LINK_PER_IP_PER_HOUR`.

## Erasure (D571)

The daily `erase-accounts` job (`ACCOUNT_ERASE_CRON`, 04:30) takes rows with `erase_after <= now()`, not undone and not
erased. Per row: claim it (`erasing_at`), delete media first (the decks this close removed, the avatar prefix), then one
transaction deletes the person's proposals elsewhere, the rows that hold the address with no FK (`magic_links`,
`deck_invites`, `waitlist_entries`), nulls `ingest_jobs.raw`/`normalized`, deletes the person's rate-limit keys, inserts the
username hold (`released_by` null), and hard-deletes the `accounts` row. FKs then cascade or unlink (cards stay, creator
null). A failure leaves `erased_at` null and the next run retries (`account.erase · failed`).

Analytics, logs and backups (D581): after erasure no row maps the Umami id to a person; logs hold ids and keyed hashes
and rotate, backups rotate. The notice says
backups are kept 30 days away from the server; that period is set in the backup tool, not enforced by the code.

## Privacy notice (E7a)

- `GET /privacy` (`routes/privacy.ts`, `public/privacy.ts`): one static English page, the same for visitors and members,
  no tracker, `main-only` on deck hosts. Linked from the landing page, sign-in, About, public pages and the deck-host
  footer (its take-down link goes to `#take-down`).
- Retention periods come from the shared constants and env, and AI, push, Google and analytics appear only when this
  server has them on. A new vendor, a new kind of personal data or a changed retention updates the notice and its
  `UPDATED` date in the same PR.
- Sign-in links and ended sessions go by the daily `prune-sign-ins` job ([auth](auth.md#sessions-d27d31)); the notice reads
  `MAGIC_LINK_RETENTION_DAYS`.
- Requests that arrive by mail: `infra/README.md` → Privacy and take-down requests.

## Hand-over and waiting decks (D576–D578)

- `PUT /decks/{id}/owner { userId }` (account owner only) moves `decks.owner_account_id` to an accepted member, who is
  mailed; the former owner stays a co-owner. Every owner change writes a `deck_owner_changes` row (reasons `owner`,
  `deletion_default`, `deletion_choice`, `admin`, `waiting`). A personal deck answers 409 `personal-deck`.
- A **waiting deck** has `owner_account_id` null and `owner_waiting_since` set (CHECKs keep the two in step, and a
  personal deck always has an owner). Nobody holds the implicit owner role, so nobody can delete or hand it over;
  memberships keep working. Platform admins are mailed when it starts.
- `/admin/decks` (Settings → Platform): assign one of its members as owner, or delete a waiting deck.
- Code that joins through the owner account must tolerate null; `waiting-deck.int.test.ts` covers list, read, search,
  members and reminders.

## Personal-data registry (D580)

`apps/api/src/privacy/personal-data.ts` classifies **every table** (`export`, `erase`, `unlink`, `expires`, `none`, with a
reason). `personal-data.int.test.ts` fails on a table missing from it, a registry entry with no table, or an FK whose
ON DELETE rule differs from the claim. A new table that holds personal data must be added there. The SC-004 scan in
`account-erasure.int.test.ts` searches every text, jsonb and text[] column for the address, names, username and user id
after erasure. `item_reactions` (066) is `export`, `erase`: rows stay while an account is closed and cascade at erasure.

## Processors: monitoring (068)

**Grafana Cloud** (Grafana Labs) is a processor, in an **EU region**. From production only, it receives app and server
numbers (no label names a person, deck or address) and `warn` and `error` lines of `api` and `worker`, cut to an
allow-list of fields (time, process, level, component, event, outcome, reason, a shortened message, request or job id,
status, error type and code). Addresses, IP addresses, links, tokens, paths, query text, card content, error messages
and stack traces are not sent. It keeps them **14 days**. The privacy notice (`/privacy`) names it.

## Runbook

- **Waiting decks**: `/admin/decks` lists them with `waitingSince`. The daily run logs `deck.owner_waiting · still` with
  `waitingDays`. Assign an owner, or delete the deck if it lost its last member.
- **Overdue erasure**: `account.erase · overdue` (a row a day past `erase_after`) or `failed` means the job is not finishing;
  read the failure in the worker log, fix, then run it now with `pnpm job:run erase-accounts`.
- **Support**: a person who deleted by mistake uses the mail's undo link inside 7 days; after erasure nothing can restore them.

## Alert thresholds

Monitoring rules over the decision events (no env vars; the two limits are code constants):

| Event | Threshold |
| --- | --- |
| `account.erase` `failed` or `overdue` | any |
| `deck.owner_waiting · still` | `waitingDays > 7` |
| `account.delete` `closed` | > 10/day |
| `account.reopen` `refused` | > 20/h |
| `me.export` `limited` | > 20/h |
| `deck.owner_change` `refused` | > 20/h |
| `users.register`, `auth.magic_link`, `waitlist.join` dropped `account_closed` | > 20/h |
| `mail.send` dropped `account_closed` | > 50/h |
| `admin.deck_delete` | any |

## Deviations from the plan

- The export has no `settings.smartShare`: the 050 guard forbids a `smartShare` property anywhere in OpenAPI, and the
  flag is operator-set and never shown by the API.
- A personal deck answers `PUT /decks/{id}/owner` with 409 `/problems/personal-deck`.
- `PUT /decks/{id}/owner` answers a co-owner with `accountOwnerRequired('deck.delete')`: `deck.handover` is not a
  `Permission` value (D576 keeps it out of the `can()` matrix), so the 403 names the right it shares with delete.
- The closing mail is sent inside the close transaction (D573) and a failed send answers 503.
- Undo restores a solo deck under the first free `<slug>-2`, `-3`, … when its slug was taken meanwhile; two undos racing
  for the same slug are not guarded.
- Undo has its own rate key (`rateKeys.reopenIp`) with the `MAGIC_LINK_PER_IP_PER_HOUR` value.
- The migration is `0040_account_deletion` (main already had `0039_mail_sends`). Its down file also deletes
  `username_holds` rows with a null `released_by` so `SET NOT NULL` can return.
- Mail "You now own a deck" uses `kind: 'other'`; no new mail kind.
- `account-export.repo.ts` (read queries for the export) and `createAdminDecksService` were added; `listWaiting` became
  `listWaitingWithMembers`, which serves both the admin list and the daily `still` run.
- Waiting mails and `deck.owner_waiting · started` are sent from `account.service` after commit, at close and at erasure.
- The web has no delete-deck control, so the hand-over e2e checks the delete right through the API.
- No env vars were added.
