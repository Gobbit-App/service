# Contract: member report API

Route class `deck` (`route-scope.ts`). Session auth. Errors are `application/problem+json`. Schemas live in `@gobbit/shared/reports`.

Shared rules for all three routes:

- The card must be readable by the caller through the existing member item read (membership, `visibleCategoriesWhere`, `itemRevealedWhere`, status `published`). Otherwise the answer is the card's 404.
- A personal deck answers 404 `not-found` as well. The action is not offered there, and the 404 tells nothing more.

## `GET /items/{id}/report`

The caller's open report on the card.

- 200 `{ report: MyReport | null }`
- `MyReport = { id, reason: 'wrong'|'broken_link'|'inappropriate'|'other', note: string|null, createdAt, updatedAt }`

## `PUT /items/{id}/report`

Creates the caller's open report, or updates it if one is open.

- Body: `{ reason, note?: string|null }`. The note is trimmed and empty becomes null; at most 500 code points; required when `reason = 'other'`.
- 201 `{ report: MyReport }` when created; 200 when updated.
- 400 `invalid`: bad reason, note too long, or `other` without a note. Never truncated.
- 429 `report-limit`: the member made `REPORT_DAILY_CAP` reports in the last 24 h. Carries `Retry-After`. Updates never hit this.
- Events: `report.submit` accepted (new | updated), or refused (daily_limit | not_found | invalid).

## `DELETE /items/{id}/report`

Withdraws the caller's open report, which deletes the row.

- 204 on success.
- 404 when no open report exists. Same body as an unreadable card.
- Event: `report.withdraw`.
