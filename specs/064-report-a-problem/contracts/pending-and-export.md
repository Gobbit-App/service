# Contract: pending notice and account export

## `GET /me/pending` (changed)

`pendingListSchema` gains:

```
reportsFixed: Array<{
  reportId: string,
  itemId: string,
  deckSlug: string,
  title: string,        // card title as the caller can read it now
  closedAt: string      // ISO
}>
```

- Includes the caller's reports with `state = 'fixed'` and `closed_at > now() - 14 days` (`REPORT_NOTICE_DAYS`), newest first, capped by `PENDING_LIST_MAX`.
- A report appears only while the caller is a member of the deck and can still read the published card (`itemRevealedWhere`, `visibleCategoriesWhere`).
- The bell (`bellState`) does not count it, and no endpoint marks it seen. It ages out after 14 days.
- Sits alongside `items`, `upcoming`, `comingUp` and 063's `published`.

## Account export (changed)

`account-export.ts` gains a section:

```
reportsMade: Array<{
  itemId, deckSlug, reason, note: string|null,
  state: 'open'|'fixed'|'dismissed'|'card_removed',
  createdAt, closedAt: string|null
}>
```

- Only reports where `reporter_user_id` is the exporting member are included. Visitor reports are never linked to anyone.
- Withdrawn reports no longer exist, so they are not exported.
