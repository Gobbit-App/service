# Quickstart: validating Report a problem (064)

Prerequisites: Docker, a local stack (`pnpm compose:up` or `pnpm dev` with Postgres), `pnpm db:migrate`. Tests build their own data, so no seed decks are needed. Contracts: [contracts/](contracts/). Data model: [data-model.md](data-model.md).

## Automated

```
pnpm typecheck && pnpm lint
pnpm test:unit      # shared reports schema, reports.service events, route-scope, personal-data, bellState
pnpm test:int       # reports, public-report, review count, pending, export/erase, prune
pnpm test:e2e -- --grep "report a problem"   # @full journey
pnpm api:openapi    # no drift after regeneration
```

## Manual scenarios

1. **Member reports** (US1)
   - Steps: in a shared deck, as a reader, open a published card → More → Report a problem → "Wrong or outdated" + a note → Send.
   - Expect: a toast saying only curators see it. Reopening the sheet shows the report, with Update and Withdraw.
2. **Personal deck**
   - Steps: open a card in your personal deck.
   - Expect: no Report action. `PUT /items/{id}/report` returns 404.
3. **Curator sees and closes** (US2)
   - Steps: as the deck owner, look at the Review pill.
   - Expect: it shows proposals + 1. The Reports section lists the card once, with the note as plain text (paste `<a href=x>y</a>`: it shows literally).
   - Then: press Fixed. The section empties and the pill drops by 1.
4. **Notice** (US4)
   - Steps: as the reader, open Notifications.
   - Expect: a "fixed" entry with a link to the card. The bell count is unchanged. Set `closed_at` back 15 days and the entry is gone.
5. **Removal**
   - Steps: report a card, archive it as the owner, then restore it.
   - Expect: the report shows `card_removed` and is not reopened. Dismissed and removed reports produce no notice.
6. **Limits**
   - Member: make 20 reports on different cards and the 21st gets 429 `report-limit` with `Retry-After`. Updating an open report still works.
   - Visitor: make a deck communal and public, open `/p/{slug}/i/{id}/report`, and submit 5 times from one address; the 6th gets the 429 page. The deck ceiling (`REPORT_VISITOR_DECK_DAILY_CAP`, a code constant) is exercised in `public-report.int.test.ts`.
7. **Visitor form** (US3)
   - The form works with JavaScript disabled. After a submit the page is the `?sent=1` thank-you, served with `Cache-Control: no-store`.
   - Filling `website` gives the same thank-you and no row.
   - A private-category card's report URL returns the same 404 as its card page.
   - A Hebrew deck renders RTL Hebrew copy.
   - The same works on a connected deck host at `/i/{id}/report`.
8. **Privacy**
   - Export the reader's account: `reportsMade` lists the report.
   - Erase the account: the curator list shows "Former member" for that report.
   - Delete the deck: its rows are gone.
9. **Records**
   - API logs show `report.submit`, `report.close` and `report.notice` events with ids and hashes only, and never the note.
   - `/metrics` on the internal port shows the `report` limiter label after a per-IP refusal.
