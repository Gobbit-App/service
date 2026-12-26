# Quickstart: Last checked date

Checks that the feature works end to end. Contract: [last-checked-api.md](contracts/last-checked-api.md). Rules: [data-model.md](data-model.md).

## Prerequisites

`pnpm install`, Docker running, `pnpm db:migrate && pnpm db:seed`, `pnpm dev`. A public communal deck with an owner and a reader. A sections file with three cards, `as-of: 2024-05`, `as of: 2024-03` and none.

## Scenarios

1. **Nothing yet**: cards that existed before show no check date, in the app and on the public page.
2. **Import (US3)**: import the file and publish the three. Two show "Last checked May 2024" and "Last checked March 2024", the third nothing. The same through the command line with a CSV.
3. **Bad month**: `as-of: 2026-13`, a month in the future and `1999-12` are each marked in the preview and not sent. Sent straight to the API, the request is a 400.
4. **List (US2)**: as the owner, view menu → "Cards to check": March first, then May. The new card isn't there. As the reader the entry is missing, and the address and the API refuse.
5. **Still correct (US1)**: press it on the first card: a message, and the card leaves the list. Its page shows this month and it does not read "Edited". The public page shows the month on the next visit. The activity log has one entry with the owner's name. Press again from "More actions": success, still one entry.
6. **Edits**: change the title, archive and restore: the month stays.
7. **Merge**: import a duplicate with `as-of: 2024-01` and apply it to the existing card: January 2024. Another without a month: unchanged.
8. **Left out**: an event, a reminder, a survey, a proposal and an archived card have no "Still correct" and are not in the list.
9. **Offline**: the action is there but explains that it needs a connection.
10. **Hebrew and size**: in a Hebrew deck the line, action, message and public page are in Hebrew. At 360 px nothing scrolls sideways.

## Automated

```
pnpm typecheck && pnpm lint && pnpm test:unit
pnpm test:int
pnpm test:e2e
pnpm build:web && pnpm budget
pnpm api:openapi   # no drift afterwards
```
