# Data model: Saved cards

No table, column, index or migration changes. This file is the only place field constraints are written; tasks and contracts cite `Entity.field`.

## Existing rows that are read

| Table | Read fields | Note |
|-------|-------------|------|
| `favorites` | member, card, `created_at` | One row per member and card. Label `favorite`. |
| `item_reactions` | member, card, kind, `created_at` | One row per member, card and kind. Label = the kind. |
| `items` | id, deck, title, type, status, deletion date | Title and type as they are now. |

## Shared schemas (`@gobbit/shared/saved`)

### `SavedLabel`

`favorite`, `like`, `useful`. Built as `favorite` followed by the reaction kinds of `@gobbit/shared/reactions`; this is also the display order.

### `SavedCard`

| Field | Type | Constraint |
|-------|------|------------|
| `itemId` | UUID | Unique within a list |
| `title` | string | The card's current title, never null |
| `type` | card type | The existing card type enum |
| `labels` | `SavedLabel[]` | 1 to 3, no repeats, in display order; always all of the caller's labels on the card, also under a filter |
| `deck` | object | `id`, `slug`, `name`, `language`, `domain`, picked from the deck schema; `slug` and `domain` follow the deck DTO's rules (personal deck `me`; `domain` only as the deck list shows it) |

The schema is strict: no other field, in particular no mark dates, other members or totals.

### `SavedQuery`

| Field | Type | Constraint |
|-------|------|------------|
| `label` | `SavedLabel` | Optional; absent means All; any other value is a 400 |
| `cursor` | string | Optional; the shared opaque cursor; a malformed one is a 400 |
| `limit` | integer | The shared page limit rule and default |

### `SavedPage`

The shared page shape: `data` (`SavedCard[]`) and `nextCursor` (string or null).

## Derived rules

| Name | Rule |
|------|------|
| `Saved.eligible` | The card's deck is one the caller can reach in this session, and the card is published, not deleted, revealed to the caller, and in at least one category the caller's role in that deck can see |
| `Saved.markedAt` | All: the latest `created_at` of the caller's marks on the card. Filter: the `created_at` of that label's mark |
| `Saved.order` | `Saved.markedAt` descending, then card id descending; the cursor holds this pair |
| `Saved.reach` | Main domain: every deck of the caller, custom domains included. Deck host: that deck only |

`Saved.markedAt` is used for order and the cursor and is not a field of `SavedCard`. The cursor contains the caller's own mark date and card id, both already known to the caller.

## Web values

| Name | Rule |
|------|------|
| `SavedList.pageSize` | 50 cards, sent as `SavedQuery.limit` |
| `SavedSearch.label` | Search value of `/saved`; a `SavedLabel` or absent; anything else is treated as absent |
| `CardSearch.back` | Search value of `/i/{id}`; only `/saved` or `/saved?label=` followed by a `SavedLabel`; anything else is treated as absent |
