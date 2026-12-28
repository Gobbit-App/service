# Card lifecycle (Phase 6, `specs/006-card-lifecycle`)

_Overview: [architecture.md](../architecture.md). Decisions: [adr.md](../adr.md)._

Archive, restore, delete and undelete for cards, through one set of service methods that every client shares.

**State machine** (status × `deleted_at`):

```
proposed ──publish (PATCH)──▶ published ──archive──▶ archived
                                  ▲                    │
                                  └──────restore───────┘
published | archived ──delete──▶ deleted (deleted_at set) ──undelete (≤ 30 days)──▶ previous status
deleted > 30 days ──prune-deleted-items (weekly)──▶ hard-deleted
```

**Routes** (session cookie or bearer; `ing_` tokens get 401):

| Route | Permission | Result |
| --- | --- | --- |
| `POST /items/{id}/archive` | `item.archive` (owner, maintainer, editor) | 200 Item, status `archived`; a repeat is a no-op 200 |
| `POST /items/{id}/restore` | `item.archive` | 200 Item, status `published`, `verifiedAt` kept; a repeat is a no-op 200 |
| `DELETE /items/{id}` | `item.delete` (owner, maintainer) | 204; a repeat is 404 (the card is hidden) |
| `POST /items/{id}/undelete` | `item.delete` | 200 Item with its previous status; 410 `undo-expired` after 30 days |
| `GET /decks/{id}/items?status=deleted` | `item.delete` | Cards deleted in the last 30 days, newest deletion first, cursor on `(deleted_at, id)`; no proposals; category visibility applies |

**Decisions**:
- **D130 / ADR-050**: every lifecycle method in `items.service` takes `actor: { user, via: 'session' }` first; routes build it with `getActor(c)`.
- **D131**: `verified_at` is set on the first publication only; restore keeps it. PATCH archived → published is 409 `/problems/use-restore`; archive or restore of a proposal is 409 `/problems/invalid-transition`.
- **D132**: soft delete. Undelete within `ITEM_UNDELETE_DAYS` (30), else 410 `/problems/undo-expired`; a deleted proposal is 404. The worker's weekly `prune-deleted-items` (`DELETED_ITEM_PRUNE_CRON`, Sundays 05:00 UTC) hard-deletes older rows. Migration `0011_item_lifecycle` only adds the partial index `items_deleted_idx (deck_id, deleted_at DESC, id DESC) WHERE deleted_at IS NOT NULL`.
- **D143**: `deckHref(slug, path)` (`apps/web/src/ui/chip-order.ts`) builds every deck-scoped href in the web app.
- **D146**: the web actions are optimistic on the cached lists, roll back on error, invalidate search, and show a 6-second Undo toast after archive and delete. Delete asks first (`window.confirm`). Actions are disabled offline.

**Web**: the card view (`/i/$itemId`) shows Archive/Restore and Delete by role; since 024 they sit in the card's own bar, Archive and Delete under "More actions" ([icons-and-actions](icons-and-actions.md)). The Archived view (`/d/$slug/archived`) lists archived cards with Restore and, for `item.delete` roles, a **Recently deleted** section with days left and Undelete. A deleted card's permalink shows "Card unavailable".

## Deviations from the 006 plan

- **`deletedAt` is optional on the Item DTO**, present only on deleted rows (the data model said nullable), so live responses are unchanged.
- **The deleted-list cursor reuses `encodeCursor`** with `deletedAt` in the `createdAt` slot.
- **PATCH proposed → published sets `verifiedAt` only when it is null**; PATCH `status: 'archived'` checks for a proposal before the permission check.
- **Private-category hiding in the deleted listing is tested at the repository level**: every `item.delete` role can read private categories, so no route-level case exists.
- **One web hook (`useLifecycle`) replaces four** (`useArchive`/`useRestore`/`useDelete`/`useUndelete`). The toast store is app-wide (`useSyncExternalStore`) so the toast survives navigation; no new dependency.
- **Optimistic inserts go into every list whose filter decides the card** (all, favorites, archived, deleted) by rank, not only "all"; category lists wait for the refetch. Undoing a restore or undelete shows no toast.
- **The card view navigates back to the deck** after archive or delete.
- **Days left are floored**, so seconds after a deletion the label reads "29 days left".
- **E2E ran locally** against `pnpm dev`; the deployed-instance run (quickstart §5) and the `PLAN.md` demo 2 tick wait for the deploy.

## Reports (064, `specs/064-report-a-problem`, ADR-097)

A reader reports a published card as wrong, a broken link, inappropriate or other, with a plain-text
note of at most 500 code points (required for "other", refused rather than cut). Reports live in their
own table, `card_reports`, never in `item_events`, and never change the card. They appear in no public
page, DTO, search, Ask or deck export.

**Who reports** (D632):

- Members of any role on shared and communal decks, on published cards they can read: "Report a
  problem" in the card's More menu (`GET`/`PUT`/`DELETE /items/{id}/report`). One open report per
  member per card; reporting again updates it, withdrawing deletes it.
- Visitors on public communal decks only: the no-JS form at `/p/{slug}/i/{id}/report`, or
  `/i/{id}/report` on the deck's own domain (see [public](public.md#public-pages-017-d177)). It has a
  honeypot, a per-IP limit and a per-deck daily ceiling, and stores nothing about the visitor.

**Routing** (D634): owners and maintainers (`item.publish`) see open reports grouped by card in the
review screen (`GET /decks/{id}/reports`), and the Review pill counts proposals plus cards with open
reports. There is no push or mail.

**Closing** (D635, D636): `POST /items/{id}/reports/close` closes every open report on a card as
`fixed` or `dismissed`; with nothing open it is 409 `/problems/no-open-reports`. Removing the card
(archive, PATCH to `archived`, PATCH back to `proposed`, delete, reminder dismiss) closes them as
`card_removed` in the same transaction. A closed report never reopens, restore and undelete included.

**Notice** (D639): a member whose report closed `fixed` sees it for 14 days in Notifications
(`reportsFixed` in `GET /me/pending`), while they can still read the card. The bell doesn't count it.

**Retention** (D640): the weekly `prune-deleted-items` job deletes reports closed more than 90 days
ago (`report.pruned` log line, `reportsPruned`). Open reports are kept. A hard-deleted card or deck
takes its reports with it.

**Limits** are code constants in `@gobbit/shared/reports`, not env vars: 20 reports per member per
24 h, 5 visitor submits per IP per hour, 50 visitor reports per deck per 24 h.

### Alert thresholds

Decision events: `report.submit`, `report.withdraw`, `report.close`, `report.notice` (ids and keyed
hashes, never the note). Until K3 turns these into rules, read them with:

```sh
# Alert: 5 or more accepted reports on one card in an hour (members and visitors together; updates count)
docker logs --since 1h <api> | jq -r 'select(.event=="report.submit" and .outcome=="accepted") | .itemId' | sort | uniq -c | awk '$1>=5'

# Alert: more than 50 refused visitor submits in an hour
docker logs --since 1h <api> | jq -c 'select(.event=="report.submit" and .channel=="visitor" and .outcome=="refused")' | wc -l
```

A per-IP refusal also writes `rate_limit.refused` (bucket `report`), so don't add the two. Honeypot
hits are `dropped`, not `refused`.

## Deviations from the 064 plan

**Decision events**

- An accepted member submit carries `reason: new | updated` (no "changed" value); the card's own
  reason is logged as `reportReason`. `daily_limit`, `per_ip` and `deck_ceiling` refusals are `warn`.
- A `not_found` refusal of a member submit omits `itemId` (client-supplied text). Withdrawing with
  nothing open answers the card's 404 and records nothing; so does a body that is not JSON.
- `report.close` for `card_removed` is recorded only when something closed.
- `report.notice` skipped is `former_member` for an erased reporter and `no_access` for one who left
  the deck or can't read the card. A lookup error after the close is not swallowed: the close stays and
  the curator sees an error.

**API and data**

- Migration `0042_card_reports`, not 0043: 063 wasn't merged, so it renumbers when it lands.
- A 400 uses the house type `/problems/validation` (`invalid` is the event reason).
- Concurrent submits can pass the daily cap or the deck ceiling by a few (`shortcut:` comments).
- Tab and carriage return are removed from notes with the other control characters.
- A fifth removal path exists (PATCH of a published card back to `proposed`) and also closes reports.
- A submit racing a removal can leave an open report, so the curators' list and count include live
  published cards only.
- A curator list item's `href` is `/i/{id}` (the app has no `/d/<slug>/i/<id>` route).
- `listFixedForMember` also takes the caller's decks with roles (`decksIn`).

**Member and curator UI**

- The sheet takes its language from the deck passed to `CardActionBar` (`useDeckLanguage()` answers
  `en` on `/i/$itemId`), and the menu label follows the card frame language. Without a deck
  (deleted-cards list) and on unrevealed reminders the action is not offered.
- A note over 500 code points is refused in the sheet (error, Send disabled). Reasons are a stacked
  `.segmented`. The report query is not persisted offline. There is a new `flag` icon.
- The Reports section renders nothing without open reports; with reports and no proposals the queue
  says "No proposals to review". It shows under `?source=` too. "Reports · N" heads it, and
  "Proposals" heads the queue only then. Curator copy is English, like the review queue.
- "Open card" is an icon link in the row's action bar; Fixed and Dismissed keep their labels on phones.
- Publish, discard and import leave the reports query alone; lifecycle actions, reminder dismiss,
  submit and withdraw refetch it.

**Visitor form**

- A `shared` deck flagged public has card pages but no report link, and its form is 404.
- A cross-site post is refused 403 by the CSRF middleware, though the spec's edge case expected it to
  count as a visitor report.
- `visitorForm(itemId)` returns the card; slug handling and the member redirect live in
  `public-pages.service`. A stale slug is a 301 on GET (404 on a deck host); a POST on the main host is
  accepted by card id.
- For a deck with its own domain, `…/report` is served on the main host too, though the card page
  redirects.
- Caddy needed its own rule: a deck host's `/i/{id}/report` goes to the API with or without a cookie.
  The POST ignores credentials and the GET ignores a stale cookie; the service worker never answers the
  path with the shell.
- Analytics has its own public screen, `/p/:deck/i/:item/report`, so form views aren't card views.

**Notice**

- The `reportsFixed` row carries only `deckSlug`, so the web reads the deck's name and language from
  the deck list. The heading "Your reports" is English; the row follows the deck's language.
- The rows live in `notifications/ReportsFixed.tsx`. A card fixed twice within 14 days shows two rows.

**Process and open items**

- The Hebrew copy (sheet, public form, notice) has not had a native review.
- Tightly coupled test and implementation tasks ran as one delegated run.
- E2E ran with Playwright against a kept stack (`pnpm test:e2e` can't build on that machine, which
  also needs gitignored overrides in `e2e/.stack/`). On the same stack `@smoke` had 83 passes and one
  timeout, `decks.spec.ts` "DELETE /decks/:id hides the deck"; this feature changes no code on that
  path, and the likely cause (containers can't reach Cloudinary) is not proven.

## Saved (067, `specs/067-saved-cards`)

`/saved` lists the cards the caller has favorited, liked or marked useful across their decks: title, type, deck and their own labels, filtered by All, Favorites, Liked or Useful (`?label=`). A row shows its labels as icons only; a filter shows icon and text, icon only below 480 px. Both name themselves in a tooltip on hover or long press. It is a read of `favorites` and `item_reactions`; nothing is stored and it adds no way to mark a card (D668).

- `GET /me/saved` (`saved.service`, `saved.repo`): one row per card, latest mark first, or by that label's date under a filter; cursor pages, no total (D670, D671).
- Only published, revealed, undeleted cards in a category the caller can see, checked in the query before paging with the deck read's helpers (D669). Cards left out leave no trace.
- A session on a custom domain lists only that deck. On the main domain, a card of a deck with its own domain is a real link that opens there through the hand-off (D673).
- Each filter is a persisted query, so it shows offline as last loaded; it refetches when shown and is invalidated when a mark change or a card's archive, restore, delete or undelete settles (D674).
- No decision is made about anyone, so there is no decision event.
- E2E tier: full.

## Reactions (066, `specs/066-like-and-useful`, ADR-100)

Members of shared and communal decks, in any role, give a published and revealed card a **Like** or a **Useful**, take it back, and see both totals. Never personal decks, visitors or public surfaces; no name is shown to anyone.

- `item_reactions` holds one row per member, card and kind; totals are counted on read, never stored.
- The optional `reactions` on the item DTO is the eligibility rule: `PUT` / `DELETE /items/{id}/reactions/{kind}` answer the same 404 as reading when it is missing, and the web draws the row only when it is there.
- Both routes are idempotent and answer that kind's `{ count, mine }`. Only a real change records `reaction.set` (`accepted` · `added`, `removed`; `refused` · `not_found`). There is no rate limit (D664).
- Rows survive archive, soft delete and leaving the deck, and cascade with a hard-deleted card or an erased account.

### Alert thresholds

No operator control, as there is no limit to tune; recorded here until they become alerts.

```text
reaction.set
# Alert: more than 300 events by one actorId in 1 h
# Alert: refused over 20% of outcomes in 1 h, with at least 50 events
```

## Deviations from the 066 plan

- D666: after a failed press the cached lists, card and search results are marked stale and refetched, unless another press on the same card is still saving. The rollback alone can restore an earlier guess when one button failed on two surfaces.
- The reaction buttons' tooltip is anchored to the row, not the button: the offline text is wider than a button and the card clipped it (seen with Hebrew words).
- The reaction words follow the reader language like all card copy (FR-010), but `useReaderLanguage` is pinned to `en` app-wide until the Hebrew switch (D595), so Hebrew decks show "Like" and "Useful" until then. The Hebrew words are covered by unit tests; the e2e spec does not assert them, and the Hebrew screenshots came from a temporary local build.

## Last checked date (069, `specs/069-last-checked`)

A card can say when somebody last confirmed its facts: `items.last_checked_at`, apart from `verified_at` (the publish time). Readers see month and year in the deck's language, in UTC ("Last checked March 2026"), and nothing when there is no date. The rules live in `@gobbit/shared/last-checked`.

- **Written only** by "Still correct" (now), by an import with a month (`as-of`, stored as the first of that month) and by publishing a proposal that has one onto an existing card (also an older date; without a month the date stays). Creating, editing, sharing, publishing, archiving and link checks never set it, and no create or edit request has the field.
- **Still correct**: `POST /items/{id}/still-correct` (session, `item.publish`), no body, 200 Item. State and the once-a-UTC-day rule are decided on the locked row; a second press the same day writes and logs nothing. 403 without the right (checked before visibility, type and state), 404 for a card the caller can't see, 409 `invalid-transition` for a proposal or archived card, 422 for an event, reminder or survey (they have dates of their own). A write logs `updated` with `lastCheckedAt`, leaves `updatedAt` alone and purges the deck's public pages; nothing is embedded or notified. A press can't be undone.
- **Due**: a published, checkable card whose date (else its publish date) is more than six calendar months old (`STALE_MONTHS`, a constant, not an env var).
- **Cards to check**: `GET /decks/{id}/items?flag=to-check` (`item.publish`; 400 with any other `status`), longest unchecked first, cursor on `(coalesce(last_checked_at, verified_at), id)`, no total.
- **Web**: a due card shows "Still correct" in its bar when Restore or Check again doesn't take the place; otherwise, and on cards not yet due, it is under "More actions". The date shows on the card in lists, on its page and in the full view.

### Deviations from the 069 plan

- A bad month is refused by the strict request schema before the import service runs, so it was not counted as `invalid_row`. A validation hook on the import route counts it (`imports.rows_refused`). The hook also counts other schema-refused rows, which were not counted before. A caller who may not import is not counted.
- The month reaches the proposal beside the draft (as `cover` does) in `imports.service`, so `ingest/import-rows.ts` is unchanged.
- An empty or repeated `as-of` field in a sections file uses the parser's existing `empty value` / `repeated` messages.
- The category-visibility case of the to-check list can't be tested: every role with `item.publish` sees private categories. The query still applies the shared filter.
- The in-app reader is still pinned to English (D595), so Hebrew card and action text show only in unit tests; the public page is the Hebrew surface that can be seen.
- `/d/$slug/to-check` is listed in `READER_ROUTES` (its sibling `/links` is English), so the action, messages and empty text follow the deck's language. The view menu name stays English.
- The fixed view names moved to `ui/deck-views-copy.ts` to keep the English-literal ratchet down (baseline lowered).
- The card footer wraps at narrow widths (age and avatar move together), fixing chips that ran under the age (`docs/bugs/log/2026-12-26-card-footer-chips-under-age.md`); it changes every card.
- The import preview shows the month in English, like the rest of that screen, not in the deck's language.

Against the go-list and roadmap (`READY.md`):

- The date is separate from the publish date, which the go-list planned to show as "last verified".
- A list publishers open when they want to, not a morning queue with a source-page comparison.
- Six months can't be changed without a release, though limits are normally env-tunable.
- "Set it to today" is stored exactly but shown as this month.
- Events, reminders and surveys are left out.
