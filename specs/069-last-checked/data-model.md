# Data model: Last checked date

This file is the only place field constraints are written; tasks and contracts cite `Entity.field`.

## `Item` (table `items`, one new column)

| Field | Type | Constraint |
|-------|------|------------|
| `lastCheckedAt` | `timestamptz(3)`, nullable (`last_checked_at`) | Default null, no backfill. Written only by "Still correct" (the server's current time), by an import (from `ImportDraft.asOf`) and by applying a proposal that has one. Never later than the moment it is written. Not in the column list of the `items_set_updated_at` trigger. |

Migration `0045_…` adds the column; the down file drops it. No index, no CHECK: the only writers are the server's own clock and the checked month.

**Who writes it**

| Action | Effect |
|--------|--------|
| Create, edit, share, email-in, archive, restore, delete, undelete, link check, publish | None |
| Import with a month | Set on the proposal; stays when published |
| "Still correct" | Set to now, unless it already falls on the current UTC day |
| Apply a proposal to an existing card | Replaced when the proposal has one, also by an older one, and the card's type is `LastChecked.checkable`; otherwise kept |

## `LastChecked` (code, `@gobbit/shared/last-checked`)

| Field | Value or rule |
|-------|---------------|
| `staleMonths` | 6 |
| `checkable` | Every card type except `event`, `reminder` and `survey` |
| `cutoff` | The given moment minus `staleMonths` calendar months in UTC, on the last day of the target month when it has no such day |
| `due` | `checkable`, published, not deleted, and `Item.lastCheckedAt`, or the publish date when null, is strictly before `cutoff`. With neither date: not due |
| `month` | Month and year in the deck's language, in UTC |

## `ImportRow` (shared parser output) and `ImportDraft` (request)

| Field | Type | Constraint |
|-------|------|------------|
| `ImportRow.asOf` | string or null | The month as written; null when absent or empty. One that breaks the rule of `ImportDraft.asOf` is a row error, found by the same check as the card limits (`rowError`), so it is found again after the row is edited |
| `ImportDraft.asOf` | string, optional | Exactly `YYYY-MM` with month 01–12, from `2000-01` to the current UTC month, read from the clock at each check and never when the module loads. The schema stays strict. A bad one refuses the request like any other bad row |

The server turns `ImportDraft.asOf` into the first day of that month at 00:00 UTC.

## Answers

| Schema | Field | Constraint |
|--------|-------|------------|
| Member card (`Item`) | `lastCheckedAt` | ISO moment or null |
| Public card (`PublicItem`) | `lastCheckedAt` | ISO moment or null; the only thing about checking in any public answer |

No create, edit or share schema has the field.

## `ItemListQuery`

| Field | Constraint |
|-------|------------|
| `flag` | Gains the value `to-check`. Allowed only with status `published` (the default) and only with `item.publish` |

**`ItemListQuery.toCheckOrder`**: `coalesce(last checked, published)` ascending, then card id ascending. The cursor carries that pair.

## Activity

`ItemEvent.changes` gains the field name `lastCheckedAt`, on the existing `updated` and `merged` kinds. No change to the database enum or its CHECK.
