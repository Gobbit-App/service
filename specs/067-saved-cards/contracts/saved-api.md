# Contract: Saved API

## `GET /me/saved`

The caller's saved cards. Route class `scoped-ok`: it answers on the main domain and on a deck's custom domain, with `Saved.reach` deciding the decks. Schemas and constraints: [data-model.md](../data-model.md).

**Query**: `SavedQuery`

| Status | When | Body |
|--------|------|------|
| 200 | Signed in; also with no marks, no decks or nothing readable | `SavedPage` |
| 400 | `label` is not a `SavedLabel`, `limit` is out of range, or `cursor` is malformed | problem |
| 401 | No valid session | problem |

**Rules**

- Only the caller's marks are read; there is no way to name another member.
- Only cards that meet `Saved.eligible` at the time of the request. A left-out card leaves no trace: no total, no placeholder, no short page before the last.
- Order and paging: `Saved.order`. `nextCursor` is null on the last page. A cursor belongs to the `label` it came from; using it with another gives a valid page from that date on, never an error or another member's data.
- Reads only: no decision event, activity or view is recorded.
- Response headers are those of the other `/me` reads.

## Web addresses

| Address | Meaning |
|---------|---------|
| `/saved` | All |
| `/saved?label=<SavedLabel>` | That filter |
| `/i/{id}?back=<CardSearch.back>` | A card whose back control, archive and delete return to Saved |

Both hosts serve `/saved` as an app page. Signed out, it goes through the normal sign-in like any member page. No web server rule changes.
