# Implementation Plan: Report a problem

**Branch**: `064-report-a-problem` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 14 (item 2), go-list E3b

**Input**: Feature specification from `specs/064-report-a-problem/spec.md`

Project override of the core template (`.specify/templates/overrides/`). Written for outside readers: the
repository is public (constitution, Constraints).

## Summary

A member of a shared or communal deck, or a visitor on a public communal deck's pages, can report a
published card. A report has a fixed reason and an optional plain-text note. Reports are stored in a
table of their own, `card_reports`, and are shown only to the deck's owners and maintainers.

- **Members** use a sheet opened from the card's More menu (`GET`/`PUT`/`DELETE /items/{id}/report`).
- **Visitors** use a no-JS form page next to the public card page (`/p/{slug}/i/{id}/report` and
  `/i/{id}/report` on a deck's own domain). The form has a honeypot, the anonymous per-IP limiter and a
  per-deck daily ceiling.
- **Curators** see a Reports section in the review screen, grouped by card. The Review pill counts
  proposals plus cards with open reports. A curator closes all of a card's reports at once as Fixed or
  Dismissed. Archiving or deleting the card closes them as Card removed, in the same transaction.
- **Reporters** whose report closed as Fixed get a 14-day notice derived in `GET /me/pending`. It is not
  counted by the bell, and it reuses 063's derived-notice pattern (D626).
- **Retention**: the weekly prune deletes closed reports after 90 days.
- **Privacy**: export and erasure follow `personal-data.ts`.

## Starting point

- main @ `671190e`. The latest migration is `0041_custom_deck_domains` (062, merged).
- `063-communal-suggestions` is specified on its own branch and not merged. It plans migration `0042` and
  adds a `published` section to `GET /me/pending` (D626).
- This feature lands after 063. It takes the next free migration number at implementation (expected
  `0043`) and puts its pending section next to 063's.
- If 063 has not merged when implementation starts, the `reportsFixed` section is added on its own. The
  shape is the same; only the order in the schema differs.
- It builds on:
  - review (D96, D189–D191; `review.service`, `d.$slug.review.tsx`);
  - public pages and the anonymous limiter (D177–D181, ADR-056);
  - the landing form pattern (PRG, honeypot, D219, D226–D228);
  - pending sections (`@gobbit/shared/reminders/pending`);
  - custom domains, where a deck host reads only through `public-deck.service` (ADR-095);
  - account deletion and export (ADR-093, `personal-data.ts`);
  - deck language (ADR-087).
- E3a (a mail link on each card) is not built. Nothing here depends on it.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), pg-boss (worker), React + Vite + TanStack Router/Query (web). Nothing new.

**Storage**: PostgreSQL 17. One new table, `card_reports` (data-model.md).

**Testing**: Vitest (unit; integration with Testcontainers); Playwright `@full`

**E2E tier**: full. Reporting is a secondary journey. It does not block core use (reading, sharing, publishing) and crosses no deployment boundary beyond the public pages, which smoke already covers. One `@full` spec covers member report → curator close as Fixed → notice, and the visitor form on a public deck (happy path and honeypot; the over-limit refusal is int-only, because the e2e stack shares one address).

**UI reference**:

- **Report sheet** (member): copies `reminders/DismissDialog.tsx`, a native `<dialog>` with a `.field-group`, a textarea and an action row. The reason radios copy `settings/AppearanceSection.tsx` (radio group in a `.field`). It opens from the existing `CardActionBar` More menu as one more `MenuAction`.
- **Reports section** (curator): copies the `review/ReviewQueue.tsx` list and `ReviewCard` rows. One row per card, with that card's reports listed under it as plain text, and an action row of two buttons (Fixed, Dismissed) from `ui/buttons`.
- **Fixed notice**: copies the existing `comingUp` / 063 `published` entry rows in the notifications list.
- **Public report form and thank-you page**: copy the landing waitlist form (`routes/landing.ts`, `public/pages.ts` layout). They use the public page shell and add a "Report a problem" text link on the public card page.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**:

- Submitting a report costs one indexed count and one upsert.
- The review count gains one count on a partial index.
- `GET /me/pending` gains one small query, covered by the reporter index.

**Constraints**: same origin; web initial bundle ≤ 150 KB gzip (the sheet and the Reports section live in already-lazy chunks); notes ≤ 500 characters

**Scale/Scope**: family and community decks; a handful of reports per deck per week

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: passes.*

| Principle | How this plan complies (or "N/A") |
|-----------|-----------------------------------|
| I. Layered API | New `routes/reports.ts` (member and curator JSON) and additions to `routes/public-pages.ts` (visitor form) parse only. `services/reports.service.ts` holds the rules: visibility through `items.service` for members and `public-deck.service` with `role = null` for visitors, `can(role,'item.publish')` for curators. `repositories/reports.repo.ts` holds the SQL. |
| II. One source of truth for contracts | `@gobbit/shared/reports` holds the Zod DTOs, reasons, note limit and default caps. `reviewCountSchema` gains `reports`, `pendingListSchema` gains `reportsFixed`, and the account export gains `reportsMade`. Then `pnpm api:openapi`. |
| III. Invariants live in the database | The migration and its down file enforce: reason enum; note length CHECK; "other needs a note" CHECK; visitor ⇒ no reporter CHECK; open ⇔ `closed_at IS NULL` CHECK; one open report per member per card (partial unique index); cascade on deck and card delete (FR-026). |
| IV. Private by default | Member reads go through the existing item read path, so a card the member can't see gives the same 404. Visitor reads go only through `public-deck.service` with `role = null`. The reports list and count need `item.publish`. Reports are never joined into public, search, Ask or deck-export reads. No IP, user agent or device is stored for visitors (FR-022). |
| V. Tests at the right tier | Unit tests for the shared schema, service rules and copy completeness (typecheck). Integration tests for the routes, the role matrix, closing on removal, prune, export/erase and the visitor form. One `@full` e2e. See the traceability table. |
| VI. Lean, offline-first web | The sheet is lazy in the card chunk and the Reports section is in the lazy review route. Imports go through the `@gobbit/shared/reports` subpath. The report actions are disabled offline and nothing is queued (spec edge case). Pending and review queries are already cached. |
| VII. Simple, optional, deployable | No new dependency and no new env var: the limits are code constants (maintainer decision, OQ-1). Deploying changes nothing for anyone until someone reports. |
| VIII. Accountable by default | `report.submit`, `report.withdraw`, `report.close` and `report.notice` decision events carry ids and keyed hashes only, never the note. The alert thresholds are in the Accountability table. **Exception**: the limits are code constants in `@gobbit/shared/reports`, not env vars (maintainer decision 2026-12-21, same as 056 survey limits and `PUBLIC_READ_PER_HOUR`); changing one is a code change and a deploy. |
| IX. Reuse before writing | Reused: the review screen, route and count; the `MoreMenu` actions; the `DismissDialog` form; the pending sections (063's derived notice); `createAnonRateLimiter`; `clientIp`; the landing PRG and honeypot; `page-copy` EN/HE; `composeInTx` hooks; the `prune-deleted-items` job; `personal-data.ts`; `decisionLogger`. See "Pruned" below. |
| X. One UI system | The UI reference line is filled in. Tokens and `ui/` primitives only; no new breakpoints, colours or layout patterns. Each UI task delivers phone and desktop screenshots, light and dark. |

### Pruned (constitution IX)

| Considered | Removed because |
|------------|-----------------|
| A separate reports inbox route and pill | The spec puts reports in the review area; one count is better than two (D634). |
| A `withdrawn` state | Withdrawing deletes the row. Nobody needs it afterwards, and the decision event records it (D631). |
| A notices table, seen marker or dismiss route | Derived in `GET /me/pending` for 14 days, as 063 does (D639). |
| Push or mail to curators | FR-017: in-app count only. |
| A new daily rate-limit window | The member cap and the per-deck visitor ceiling are rolling-24 h counts on `card_reports` itself. Rows are the counter (D637). |
| New Prometheus counters | Decision events are already counted by `decisionLogger.record`. Only the `report` limiter label is added to the fixed `LIMITERS` set (D642). |
| A per-card reported flag or count on items or item DTOs | FR-011 says reports never change the card. Members fetch their own report only when the sheet opens. |
| A new prune job | The weekly `prune-deleted-items` job gains one delete (D640). |
| Item events for reports | Reports are not changes to the card (spec Clarifications). |
| An owner setting to turn reporting off | Not asked for (spec Assumptions). |

## Decisions this plan pins down

Full reasoning is in [research.md](research.md). This feature reserves D631–D645 and ADR-097 (`specs/README.md`).

| ID | Decision | ADR? |
|----|----------|------|
| D631 | Reports live in their own table, `card_reports`, not in `item_events`. There is at most one open report per member per card (partial unique index), and reporting again updates it. Withdrawing deletes the row. States are open, fixed, dismissed and card_removed; a closed report never reopens. | ADR-097 |
| D632 | Who reports: members in any role on shared and communal decks, for published cards they can read; visitors only on public communal decks through the public pages (both hosts). Never on personal decks. A curator may report their own deck's cards. | ADR-097 |
| D633 | Reasons are a fixed enum (`wrong`, `broken_link`, `inappropriate`, `other`). The note is plain text, trimmed, at most 500 code points, and required for `other`. Anything longer is refused (400), never cut. The note is rendered only as text. | no |
| D634 | Routing: `GET /decks/{id}/reports` lists open reports grouped by card (`item.publish`). `GET /decks/{id}/review/count` gains `reports`, the number of cards with open reports. The Review pill shows `count + reports`, and the review screen gets a Reports section. | ADR-097 |
| D635 | Closing: `POST /items/{id}/reports/close {outcome: fixed\|dismissed}` closes every open report on the card in one statement and records `closed_by` and `closed_at`. Closing when nothing is open answers 409 `no-open-reports`. | no |
| D636 | Removal closes as `card_removed` in the same transaction as each of the four removal writes: archive, `update` to `archived`, soft delete and reminder dismiss (`inTx` hooks; `items.repo.softDelete` and `reminders.repo.dismiss` gain an `inTx` parameter). Restore and undelete do not reopen. A hard delete, prune or deck delete cascades the rows away. | no |
| D637 | Member cap: reports a member created in the last 24 h across all decks (rows in `card_reports`), default 20. Over the cap → 429 `report-limit` with `Retry-After`. Updates do not count. Withdrawn rows are gone, and they reach nobody. | no |
| D638 | Visitor form: `GET`/`POST /p/{slug}/i/{itemId}/report` and the deck-host `GET`/`POST /i/{itemId}/report`, route class `anon`.<br>• Visibility goes through `public-deck.service`, so the 404 matches the card page.<br>• `Cache-Control: no-store`; PRG with a 303 to `…/report?sent=1`.<br>• Honeypot `website`: same thank-you, nothing stored.<br>• Limits: anon limiter bucket `report` per IP (default 5/h) and a per-deck 24 h ceiling on visitor rows (default 50) → 429 page.<br>• Session credentials are ignored, so a visitor report never carries a user.<br>• No address, user agent or device is stored. | ADR-097 |
| D639 | Notice: `GET /me/pending` gains `reportsFixed`, the caller's reports closed `fixed` in the last 14 days on cards they can still read (`itemRevealedWhere`, `visibleCategoriesWhere`, membership). It is not counted by the bell and has no table. `report.notice` is recorded as created or skipped at close. | ADR-097 |
| D640 | Retention: the weekly `prune-deleted-items` job also deletes reports where `closed_at < now() - 90 days` (`REPORT_RETENTION_DAYS = 90`, a code constant; FR-015 fixes the period). | no |
| D641 | Privacy: `card_reports` has fate `['export','unlink']` in `personal-data.ts`. The export gains `reportsMade` (card id, deck slug, reason, note, state, created/closed). Erasing a member sets `reporter_user_id` and `closed_by_user_id` to null, shown as "Former member". Reports never appear in search, Ask, deck exports or public DTOs. | no |
| D642 | Accountability: the `report.submit` / `report.withdraw` / `report.close` / `report.notice` decision events. `report` is added to the `LIMITERS` label set. Alerts fire on ≥ 5 accepted reports on one card in an hour (aggregate by `itemId` from the events) and on visitor refusals > 50/h. | no |
| D643 | Web: "Report a problem" is a `MenuAction` in `CardActionBar` for published cards in non-personal decks, offline-disabled. The sheet loads `GET /items/{id}/report` when opened, so the member sees their open report and can change or withdraw it. The Reports section sits in `d.$slug.review.tsx` above the proposals. | no |
| D644 | Language: the sheet copy is a `Record<Language, …>` in `cards/report-copy.ts`, taken from the deck (`useDeckLanguage`). The public form copy is in `public/page-copy.ts` (EN/HE). The curator Reports section follows the review screen's language approach, so it adds no language path of its own. | no |
| D645 | Overlap with E3a: the About sheet's "Report a problem" (app bugs → issue tracker) is unchanged. When E3a is built, its per-card mail link is not added to cards that have the report action; the go-list records this. | no |

ADR-097, "Card reports: own table, routed to curators in the review area, closed per card", records D631, D632, D634, D638 and D639 at close-out.

## Project Structure

### Documentation (this feature)

```text
specs/064-report-a-problem/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── member-api.md        # GET/PUT/DELETE /items/{id}/report
│   ├── curator-api.md       # GET /decks/{id}/reports, POST /items/{id}/reports/close, review count
│   ├── public-form.md       # visitor form pages (both hosts)
│   └── pending-and-export.md # reportsFixed section, reportsMade export section
├── tasks.md
└── implementation-notes.md
```

### Source Code (repository root)

```text
packages/shared/src/
├── reports/index.ts                     # NEW: reasons, note limit, caps defaults, DTO schemas (subpath @gobbit/shared/reports)
├── schemas/ingest.ts                    # reviewCountSchema gains `reports`
├── reminders/pending.ts                 # pendingListSchema gains `reportsFixed`
└── account-export.ts                    # gains `reportsMade`
packages/db/
├── src/schema/card-reports.ts           # NEW table (+ export in schema/index.ts)
└── migrations/00NN_card_reports.sql + down/00NN_card_reports.down.sql   # next free number (expected 0043)
apps/api/src/
├── routes/reports.ts                    # NEW: member + curator JSON routes
├── routes/public-pages.ts               # visitor form GET/POST on both hosts
├── public/pages.ts, public/page-copy.ts # form + thank-you pages, report link on card page, EN/HE copy
├── services/reports.service.ts          # NEW: submit/update/withdraw/list/close/closeForRemoval/visitorSubmit
├── services/reports.events.ts           # NEW: typed decision events
├── services/review.service.ts           # count gains `reports`
├── services/items.service.ts            # archive, update→archived, remove pass the close-on-removal inTx hook
├── services/reminders.service.ts        # dismiss passes the same hook
├── services/pending.service.ts          # reportsFixed section
├── repositories/reports.repo.ts         # NEW
├── repositories/items.repo.ts           # softDelete gains inTx
├── repositories/reminders.repo.ts       # dismiss gains inTx
├── repositories/account-export.repo.ts  # reportsMade
├── jobs/prune-deleted-items.ts          # also prunes closed reports > 90 days
├── access/route-scope.ts                # classify new routes
├── privacy/personal-data.ts             # card_reports entry
├── metrics/catalogue.ts                 # LIMITERS + 'report'
└── app.ts                               # report anon limiter wiring
apps/api/test/                           # reports.int.test.ts, public-report.int.test.ts, + review/pending/export/prune additions
apps/web/src/
├── cards/CardActionBar.tsx              # "Report a problem" MenuAction
├── cards/ReportSheet.tsx + report-copy.ts   # NEW
├── api/reports.ts                       # NEW queries/mutations
├── api/review.ts                        # count type
├── review/ReportsSection.tsx            # NEW (rendered by d.$slug.review.tsx)
├── app/BottomBar.tsx (ReviewPill)      # count + reports
└── notifications (pending list)         # reportsFixed rows
e2e/tests/full/report-a-problem.spec.ts  # NEW @full
docs/design/card-lifecycle.md            # Reports section; link from public.md; ADR-097 in docs/adr.md + architecture index row
```

**Structure Decision**: one new shared subpath, one table, one service, repo and route file, and two new web components. Everything else extends existing modules (review, pending, public pages, items lifecycle, prune, privacy). No new package or folder beyond `packages/shared/src/reports/`.

## Invariant → test traceability

| Invariant / rule (spec FR or D-number) | Enforced in (DB / service / route / UI) | Test (file, tier) |
|----------------------------------------|------------------------------------------|-------------------|
| FR-001/D632: any role on shared or communal decks; none on personal | service (`deck.kind`), existing item read | `reports.int.test.ts`, int (role matrix × deck kinds) |
| FR-002/003: visitors only on public communal decks; 404 parity | service via `public-deck.service`, role null | `public-report.int.test.ts`, int |
| FR-004/005/D633: reason enum, note ≤ 500, other needs note, plain text | Zod + DB CHECKs; UI renders text | `reports/index.test.ts`, unit; `reports.int.test.ts`, int; `ReportsSection.test.tsx`, unit (no link rendering) |
| FR-006/D631: one open per member per card; update; withdraw deletes | partial unique index + upsert | `reports.int.test.ts`, int |
| FR-007/D644: deck language | copy records (typecheck); page-copy | `public-report.int.test.ts` (he deck), int |
| FR-008: visible only to curators and the reporter; never public, search, Ask or exports | service `item.publish`; no joins elsewhere | `reports.int.test.ts` (editor and reader get 404/403), int; `public-report.int.test.ts` (card page never shows reports), int |
| FR-009/017/D634: review count includes cards with open reports | `review.service.count` | `review.int.test.ts`, int |
| FR-010: grouped per card, reporter labels | repo query | `reports.int.test.ts`, int |
| FR-011: card unchanged by reports | no writes to items | `reports.int.test.ts` (item `updatedAt` unchanged), int |
| FR-012/014/D635: close all as fixed or dismissed; never reopen | service + CHECK | `reports.int.test.ts`, int |
| FR-013/D636: archive, update→archived, delete or reminder dismiss closes as card_removed in the same tx; restore doesn't reopen | items.service and reminders inTx hooks | `reports.int.test.ts`, int |
| FR-015/D640: closed reports pruned after 90 days | prune job | `prune-deleted-items.int.test.ts`, int |
| FR-016/D639: Fixed notice for 14 days, readable only, not on the bell | pending.service; web bell counts `items` only | `pending.int.test.ts`, int; `pending.test.ts` (bellState), unit |
| FR-018/D637: member daily cap | service count | `reports.int.test.ts`, int |
| FR-019/D638: per-IP and per-deck visitor limits | anon limiter + service count | `public-report.int.test.ts`, int |
| FR-020: honeypot drops silently | service | `public-report.int.test.ts`, int |
| FR-022: nothing identifying a visitor stored | schema has no such column | `public-report.int.test.ts` (row shape), int |
| FR-023/024/D642: decision events, no note | `reports.events.ts` | `reports.service.test.ts`, unit |
| FR-025/D641: export includes reports; erasure unlinks | export repo; FK set null | `account-export.int.test.ts`, `account-erasure.int.test.ts`, int; `personal-data.test.ts`, unit |
| FR-026: deck delete removes reports | FK cascade | `reports.int.test.ts`, int |
| Route scope: new routes classified | `route-scope.ts` | `route-scope.test.ts`, unit |
| Journey: member report → close Fixed → notice; visitor form | UI + API | `e2e/tests/full/report-a-problem.spec.ts`, @full |

## Accountability

Constitution VIII, ADR-060; convention in `docs/design/api-conventions.md#decision-events`.

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| Member submits or updates a report | `report.submit` | accepted · new, updated · changed; refused · daily_limit, not_found, invalid | requestId, actorId, deckId, itemId, reportId, reason (enum) | info (refused: warn for daily_limit) | aggregate by itemId; rate | ≥ 5 accepted on one itemId in 1 h (FR-024) | `reports.service.test.ts`, unit |
| Visitor submits a report | `report.submit` (`channel: visitor`) | accepted; refused · per_ip, deck_ceiling, not_found, invalid; dropped · honeypot | requestId, deckId, itemId, reportId, ipHash (keyed) | info / warn | refusal rate; aggregate by deckId | visitor refusals > 50/h; ≥ 5 accepted on one itemId in 1 h | `public-report.int.test.ts`, int |
| Member withdraws a report | `report.withdraw` | accepted | requestId, actorId, itemId, reportId | info | aggregate | none | `reports.service.test.ts`, unit |
| Curator closes a card's reports | `report.close` | fixed, dismissed · `count` closed; refused · no_open_reports, forbidden | requestId, actorId, deckId, itemId, count | info | aggregate | none | `reports.int.test.ts`, int |
| Removal closes reports | `report.close` (`outcome: card_removed`, actor = the remover) | card_removed | requestId, actorId, itemId, count | info | aggregate | none | `reports.int.test.ts`, int |
| Notice for the reporter at a Fixed close | `report.notice` | created; skipped · visitor, former_member, no_access | requestId, reportId, reporterId | info | aggregate | none | `reports.int.test.ts`, int |
| Prune of closed reports | existing `prune-deleted-items` job summary log gains `reportsPruned` | count | jobId | info | instance | none | `prune-deleted-items.int.test.ts`, int |

The `ipHash` is the keyed hash already used for anonymous limiter refusals (`recordIpRefusal`). The note never appears in a record.

**Operator controls**: none at runtime. `REPORT_DAILY_CAP` (20), `REPORT_VISITOR_PER_IP_PER_HOUR` (5) and `REPORT_VISITOR_DECK_DAILY_CAP` (50) are code constants in `@gobbit/shared/reports`; a change is a one-line PR. There is no alerting backend until K3. Until then the thresholds are recorded in this table and in `docs/design/card-lifecycle.md`, with the log query that reads them (api-conventions § Decision events). K3 turns them into rules.

## Needs approval

Nothing. The three limits proposed as env vars were refused on 2026-12-21 in favour of code constants (spec OQ-1, FR-021).

## Rollout

- **Migrations**: `00NN_card_reports` (the next free number, expected 0043 after 063's 0042). It creates one table, two enums and the indexes. It is reversible with the down file and needs no backfill.
- **Env / config**: none. No env var, so no README env row, Compose change or CHANGELOG entry.
- **API client**: yes, `pnpm api:openapi` (new routes; review count, pending and export schemas).
- **Deploy order / flags**: the normal CI → Dokploy flow. No flag. Public card pages gain a static link, and their cached copies expire within the 300 s TTL.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Visitor spam across many addresses floods a deck's curators | M / M | Per-deck 24 h ceiling (50), honeypot, refusal alert; reports never change the card |
| A cross-site form posts visitor reports from victims' browsers | L / L | Visitor reports carry no credentials and are bounded by the same per-IP and per-deck limits; there is no state to forge (security stage to confirm) |
| Migration number clashes with 063 or another merge | M / L | Take the next free number at implementation |
| 063's `published` pending section isn't merged yet | M / L | `reportsFixed` is independent; the order in the schema is resolved at rebase |
| The notice isn't noticed (bell doesn't count it) | M / L | The sheet shows the report's state too; revisit with 063's D626 alternative if asked |
| A Review pill counting reports confuses curators who only expect proposals | L / L | The Reports section is labelled and appears first; the copy says "cards reported" |

## Settle before starting

- [ ] 063 merged, or at least its migration number known, before generating the migration.

## Complexity Tracking

No constitution violations.
