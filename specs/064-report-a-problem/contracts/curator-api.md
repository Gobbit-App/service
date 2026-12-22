# Contract: curator report API

Route class `deck`. Every route requires `can(role, 'item.publish')` (owners and maintainers). An editor or reader gets the same answer as for the review routes today (403 `forbidden` for a member without the permission, 404 for a non-member).

## `GET /decks/{id}/reports`

Lists the open reports, grouped by card.

```
200 {
  data: Array<{
    item: { id, title, type, href },           // href via deckHref(slug, path)
    latestAt,                                   // newest open report on the card
    reports: Array<{
      id, reason, note: string|null, createdAt,
      reporter: { kind: 'member', name } | { kind: 'former_member' } | { kind: 'visitor' }
    }>
  }>,
  truncated: boolean
}
```

- Cards are ordered by `latestAt` descending; reports within a card newest first. Not paginated: the open set is small. At most `REPORTS_LIST_MAX` (100) cards are returned, and the response carries `truncated: boolean`.
- `name` comes from `displayNameSql` (profile name, else username, else "Member"). It never includes an email.
- `note` is plain text; clients render it as text only.

## `POST /items/{id}/reports/close`

Closes every open report on the card at once.

- Body: `{ outcome: 'fixed' | 'dismissed' }`
- 200 `{ closed: number }`
- 409 `no-open-reports` when nothing is open.
- Events: `report.close` (outcome, count); `report.notice` (created | skipped) per member reporter, for `fixed` only.

## `GET /decks/{id}/review/count` (changed)

- 200 `{ count, reports }`
- `count`: proposals, unchanged.
- `reports`: the number of distinct cards in the deck with open reports.
- The web Review pill shows `count + reports`.

## Removal (no route)

`items.service.archive` and `remove` close open reports as `card_removed`, in the same transaction, with `closed_by_user_id` set to the actor. Restore and undelete do nothing to reports.
