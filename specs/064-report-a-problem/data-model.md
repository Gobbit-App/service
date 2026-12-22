# Data model: Report a problem (064)

## Table `card_reports` (new)

Migration `00NN_card_reports` (the next free number, expected 0043) and hand-written `down/00NN_card_reports.down.sql`.

| Column | Type | Null | Notes |
|--------|------|------|-------|
| `id` | uuid | no | PK, `gen_random_uuid()` |
| `deck_id` | uuid | no | FK `decks(id)` ON DELETE CASCADE (FR-026) |
| `item_id` | uuid | no | FK `items(id)` ON DELETE CASCADE (hard delete / prune) |
| `reporter_user_id` | uuid | yes | FK `users(id)` ON DELETE SET NULL. Null for a visitor or an erased member |
| `from_visitor` | boolean | no | default false |
| `reason` | `card_report_reason` enum | no | `wrong`, `broken_link`, `inappropriate`, `other` |
| `note` | text | yes | plain text; control characters other than newline (C0/C1) and bidi overrides/isolates (U+202A–U+202E, U+2066–U+2069) are removed, then trimmed; empty → null |
| `state` | `card_report_state` enum | no | `open`, `fixed`, `dismissed`, `card_removed`; default `open` |
| `closed_by_user_id` | uuid | yes | FK `users(id)` ON DELETE SET NULL |
| `closed_at` | timestamptz(3) | yes | |
| `created_at` | timestamptz(3) | no | default now() |
| `updated_at` | timestamptz(3) | no | default now(); the project's auto-timestamp trigger |

### Constraints

- `card_reports_note_len_chk`: `note IS NULL OR char_length(note) <= 500`
- `card_reports_other_note_chk`: `reason <> 'other' OR note IS NOT NULL`
- `card_reports_visitor_chk`: `NOT from_visitor OR reporter_user_id IS NULL`
- `card_reports_closed_chk`: `(state = 'open') = (closed_at IS NULL)`

### Indexes

- `card_reports_open_member_uq`: UNIQUE `(item_id, reporter_user_id) WHERE state = 'open' AND reporter_user_id IS NOT NULL` (D631)
- `card_reports_deck_open_idx`: `(deck_id, item_id) WHERE state = 'open'`. Used by the reports list and the review count.
- `card_reports_item_open_idx`: `(item_id) WHERE state = 'open'`. Used by the close and the removal update.
- `card_reports_reporter_idx`: `(reporter_user_id, created_at)`. Used by the member cap, `reportsFixed` and export.
- `card_reports_visitor_deck_idx`: `(deck_id, created_at) WHERE from_visitor`. Used by the per-deck visitor ceiling.
- `card_reports_closed_idx`: `(closed_at) WHERE state <> 'open'`. Used by the prune.

The deck of a report always equals the card's deck. Cards never move between decks, so no trigger is needed. The service sets `deck_id` from the loaded card.

## State transitions

```
(none) --submit--> open --update--> open
open --withdraw--> (row deleted)
open --close fixed|dismissed (curator)--> fixed | dismissed
open --archive/delete card--> card_removed
fixed | dismissed | card_removed --90 days--> (row deleted by prune)
```

A closed state never changes again. A new report after a close is a new row.

## Changes to existing contracts (no table changes)

- `reviewCountSchema` (`packages/shared/src/schemas/ingest.ts`): `{ count, reports }`. `reports` is the number of distinct cards with open reports.
- `pendingListSchema` (`packages/shared/src/reminders/pending.ts`): adds `reportsFixed: ReportFixedEntry[]` (see contracts/pending-and-export.md).
- `account-export.ts`: adds a `reportsMade` section.
- `apps/api/src/privacy/personal-data.ts`: adds `card_reports: { fate: ['export', 'unlink'], why }`.

## Shared constants (`@gobbit/shared/reports`)

| Name | Value | Kind |
|------|-------|------|
| `REPORT_REASONS` | `['wrong','broken_link','inappropriate','other']` | enum source for Zod and the DB |
| `REPORT_NOTE_MAX` | 500 | code constant (FR-005) |
| `REPORT_DAILY_CAP` | 20 | code constant (FR-018, FR-021) |
| `REPORT_VISITOR_PER_IP_PER_HOUR` | 5 | code constant (FR-019, FR-021) |
| `REPORT_VISITOR_DECK_DAILY_CAP` | 50 | code constant (FR-019, FR-021) |
| `REPORTS_LIST_MAX` | 100 | code constant (cards per reports list) |
| `REPORT_NOTICE_DAYS` | 14 | code constant (FR-016) |
| `REPORT_RETENTION_DAYS` | 90 | code constant (FR-015) |
