# Contract: Last checked API

Constraints: [data-model.md](../data-model.md).

## `POST /items/{id}/still-correct`

Marks a card as still correct now. Session only; route class `deck`. No request body.

| Status | When | Body |
|--------|------|------|
| 200 | Marked, or already marked on this UTC day (nothing written) | `Item` |
| 401 | No valid session | problem |
| 403 | A member of the deck without `item.publish`, whether or not they can see the card | problem |
| 404 | Unknown or deleted card, not a member, or a card hidden from this publisher | problem |
| 409 `invalid-transition` | The card is a proposal or archived | problem |
| 422 | The type is not `LastChecked.checkable` | problem |

**Rules**

- The right is checked before visibility, type and state, so a member without it gets the same answer for every card of the deck.
- State and the same-day rule are decided on the locked row, in the transaction that writes. Of two presses at once one writes and both answer 200; a card archived or deleted in between answers 409 or 404.
- `Item.lastCheckedAt` and one `updated` activity row with `changes: ["lastCheckedAt"]` are written in one transaction.
- After a write is committed the deck's stored public pages are purged. No embedding, snapshot or notification work is queued.

## `GET /decks/{id}/items?flag=to-check`

The cards that are `LastChecked.due`, in `ItemListQuery.toCheckOrder`.

| Status | When |
|--------|------|
| 200 | `ItemPage`; empty when nothing is due |
| 400 | `status` is not `published` (also `deleted` and `upcoming`), or the cursor is malformed |
| 401 | No valid session |
| 403 | No `item.publish` |
| 404 | Unknown deck, or not a member |

The other filters (`category`, `type`, `favorite`, `limit`) work as on the plain list; a `type` that is not `LastChecked.checkable` gives an empty page. Cards in categories the member can't see are left out. No total is returned.

## `POST /decks/{id}/imports`

Each draft may have `asOf` (`ImportDraft.asOf`). A bad value is a 400 naming the row, recorded like other bad rows. `POST /ingest`, `POST /decks/{id}/items` and `PATCH /items/{id}` have no such field, and none sets the date.

## Import file grammar

Sections file, among the fields under a `##` heading:

```text
## Plumber
as-of: 2024-05
```

CSV: a column `as-of`; an empty cell means none.

- Names are read in any letter case, and `as of` is the same as `as-of`. No other name may have a space, so other lines of that shape stay text as today.
- Row error: `as-of: use a month like 2024-05, from 2000-01 to this month`.
- Plain lines and Markdown lists have no fields.

## Public page `/p/{slug}/i/{id}` and public card answers

The page shows one line, `Last checked March 2026` or its Hebrew sentence, only when the date is set. The public answer carries `PublicItem.lastCheckedAt`.

## Web addresses

| Address | Meaning |
|---------|---------|
| `/d/{slug}/to-check` | "Cards to check". Offered to members with `item.publish`; anyone else gets the refusal view "Links to check" shows |
