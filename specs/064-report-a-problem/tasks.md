---

description: "Tasks for 064 Report a problem"
---

# Tasks: Report a problem

**Input**: Design documents from `specs/064-report-a-problem/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**:

- The migration number is fixed at T002 (the next free one after 063's 0042).

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: full, from plan Technical Context. The journey is secondary, not critical.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US4 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: table, shared contracts and plumbing that every story uses.

- [X] T001 Add the Drizzle table `card_reports` in packages/db/src/schema/card-reports.ts and export it from packages/db/src/schema/index.ts.
  - Columns, enums, CHECKs and indexes exactly as data-model.md `card_reports`: `card_reports.id`, `.deck_id`, `.item_id`, `.reporter_user_id`, `.from_visitor`, `.reason`, `.note`, `.state`, `.closed_by_user_id`, `.closed_at`, `.created_at`, `.updated_at`.
  - Constraints: `card_reports_note_len_chk`, `card_reports_other_note_chk`, `card_reports_visitor_chk`, `card_reports_closed_chk`.
  - Indexes: `card_reports_open_member_uq`, `card_reports_deck_open_idx`, `card_reports_item_open_idx`, `card_reports_reporter_idx`, `card_reports_visitor_deck_idx`, `card_reports_closed_idx`.
- [X] T002 Run `pnpm db:generate` → packages/db/migrations/00NN_card_reports.sql (next free number; expected 0043) with the `updated_at` auto-timestamp trigger, plus a hand-written packages/db/migrations/down/00NN_card_reports.down.sql (drop table, then both enums).
- [X] T003 [P] [int] Migration round-trip and constraints in packages/db/test/card-reports.int.test.ts. Cover:
  - each CHECK in data-model.md `card_reports`: note length 500 accepted / 501 refused for `card_reports.note`; `other` without a note refused; visitor with a reporter refused; open with `closed_at` refused;
  - the partial unique index allows a second open report by another member and a new open report after a close;
  - deck delete and item hard delete cascade (FR-026);
  - user delete sets `card_reports.reporter_user_id` and `card_reports.closed_by_user_id` to null.
- [X] T004 [P] Shared module packages/shared/src/reports/index.ts, exported as subpath `@gobbit/shared/reports` in packages/shared/package.json:
  - constants from data-model.md § Shared constants, including the three limits (FR-021: code constants, no env var);
  - `reportReasonSchema` (values of data-model.md `card_reports.reason`);
  - `reportNoteSchema` (data-model.md `card_reports.note`: control and bidi characters removed, trimmed, empty → null, refused not cut);
  - `reportInputSchema` (other needs a note);
  - `myReportSchema`, `reportsListSchema` and `closeReportsSchema` (contracts/member-api.md, contracts/curator-api.md);
  - `reportFixedEntrySchema` and `reportsMadeEntrySchema` (contracts/pending-and-export.md).
- [X] T005 [P] [unit] Schema tests in packages/shared/src/reports/index.test.ts. Cover:
  - each reason accepted and an unknown one refused;
  - for the note: removes control and bidi-override characters but keeps newlines, trims, empty → null, counts code points (an emoji counts as 1), 500 passes and 501 refused, required for `other`.
- T006 (removed 2026-12-21): no limits config. The limits are code constants from T004 (data-model.md § Shared constants), imported directly by the services and app.ts.
- [X] T007 [P] Decision event types `report.submit`, `report.withdraw`, `report.close` and `report.notice` in apps/api/src/services/reports.events.ts, following the `landing.events.ts` template. Outcomes and reasons follow plan § Accountability. Fields are ids and keyed hashes only, with no note field in the type.
- [X] T008 [P] Add `card_reports: { fate: ['export', 'unlink'], why }` to apps/api/src/privacy/personal-data.ts (D641). The existing `personal-data.test.ts` [unit] must pass.
- [X] T009 Repository apps/api/src/repositories/reports.repo.ts. Methods:
  - `findOpenByMember`, `upsertOpen` (`onConflictDoUpdate` on `card_reports_open_member_uq`, with `targetWhere` repeating the index predicate), `deleteOpenByMember`;
  - `countCreatedSince(reporterId, since)` and `countVisitorSince(deckId, since)`;
  - `insertVisitor`, `listOpenByDeck(deckId, limit)` (grouped by card, ordered per contracts/curator-api.md, reporter label through `displayNameSql`), `countOpenCards(deckId)`;
  - `closeOpenForItem(txOrDb, itemId, state, closedBy)` (returns the closed rows' reporter ids);
  - `listFixedForMember(userId, since, limit)` (joins with `itemRevealedWhere` / `visibleCategoriesWhere` for the member's role);
  - `listMadeByMember(userId)` and `pruneClosedBefore(at)`.
  - Wire it in the app/worker deps.

**Checkpoint**: table, contracts, events and repo exist. The stories can start.

---

## Phase 2: User Story 1 - A member reports a problem with a card (Priority: P1) 🎯 MVP

**Goal**: a member of a shared or communal deck reports a published card they can read, then sees, updates or withdraws their open report.

**Independent Test**: as a reader of a communal deck, report a card, reopen the sheet and see the report; update it; withdraw it; personal deck has no action; the 21st report in 24 h is refused.

### Tests for User Story 1

- [X] T010 [P] [US1] [int] apps/api/test/reports.int.test.ts, member section. Cover:
  - FR-001: every role (owner, maintainer, editor, reader) × shared and communal can report; personal → 404.
  - FR-003: 404 parity with `GET /items/{id}` for a non-member, a private category, a proposal, a hidden reminder, archived and deleted cards.
  - FR-006: second PUT updates the same row; `GET` returns it; `DELETE` removes the row; `DELETE` with nothing open → 404.
  - D633: 400 for a bad reason, an over-long note, or `other` without a note (data-model.md `card_reports.note`, `card_reports.reason`).
  - FR-018/D637: 20 creates pass and the 21st → 429 `report-limit` with `Retry-After`; an update at the cap passes.
  - FR-011: the item's `updatedAt` and status are unchanged.
- [X] T011 [P] [US1] [unit] apps/api/src/services/reports.service.test.ts, member rules and events (FR-023): `report.submit` accepted (new, updated) and refused (daily_limit, not_found, invalid); `report.withdraw`; no event payload contains the note.

### Implementation for User Story 1

- [X] T012 [US1] apps/api/src/services/reports.service.ts: `getMine`, `submit` and `withdraw`.
  - Load the card through the existing member item read in `items.service`, for 404 parity.
  - Refuse personal decks with the same 404.
  - Validate with `reportInputSchema`.
  - Before a new insert, count against `REPORT_DAILY_CAP`; `Retry-After` comes from the oldest counted `card_reports.created_at` + 24 h.
  - Record events (T007).
- [X] T013 [US1] apps/api/src/routes/reports.ts: `GET`/`PUT`/`DELETE /items/{id}/report` with OpenAPI definitions (contracts/member-api.md). Register them in app.ts, and classify all three as `deck` in apps/api/src/access/route-scope.ts (`route-scope.test.ts` [unit] must pass).
- [X] T014 [US1] Run `pnpm api:openapi` to regenerate @gobbit/api-client.
- [X] T015 [P] [US1] apps/web/src/api/reports.ts: `myReportQuery(itemId)` (fetched on sheet open, not persisted for offline) plus `submitReport` and `withdrawReport` mutations that invalidate it.
- [X] T016 [US1] apps/web/src/cards/report-copy.ts: `Record<Language, ReportCopy>` (EN/HE, whole sentences; D644).
  - apps/web/src/cards/ReportSheet.tsx: a native `<dialog>` copying `reminders/DismissDialog.tsx`, with reason radios copying `settings/AppearanceSection.tsx`, a note textarea with a counter at the limit of data-model.md `card_reports.note`, Send/Update and Withdraw, and the confirmation saying only the deck's curators see it.
  - Language via `useDeckLanguage()`; member names inside `<bdi>`.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with DismissDialog.
- [X] T017 [US1] apps/web/src/cards/CardActionBar.tsx: add the "Report a problem" `MenuAction` for published cards in non-personal decks. It is disabled offline with the existing offline hint and opens `ReportSheet`.
  - Icon from `ui/icons` per ADR-059; if none fits, add one there.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the existing More menu.
- [X] T018 [P] [US1] [unit] apps/web/src/cards/ReportSheet.test.tsx: open report prefilled; `other` needs a note before Send is enabled; the counter stops at 500; Withdraw is shown only with an open report; offline disables the action (CardActionBar).

**Checkpoint**: US1 works alone. Reports are stored, but no one sees them yet.

---

## Phase 3: User Story 2 - Curators see and close reports (Priority: P1)

**Goal**: owners and maintainers see open reports grouped per card in the review area, with a count in the Review pill, and close a card's reports as Fixed or Dismissed. Archive or delete closes them as Card removed.

**Independent Test**: report two cards as two members; as the owner, the pill shows proposals + 2; the Reports section lists each card once with its reports as plain text; Fixed empties it; archiving a reported card closes its reports; an editor gets nothing.

### Tests for User Story 2

- [X] T019 [P] [US2] [int] apps/api/test/reports.int.test.ts, curator section. Cover:
  - FR-008: an editor or reader → 403 on list and close; a non-member → 404.
  - FR-010: grouping and order, with reporter labels member, `former_member` and `visitor`, and no email in the payload.
  - `truncated` when over `REPORTS_LIST_MAX`.
  - FR-012/D635: close fixed or dismissed sets `card_reports.state`, `.closed_by_user_id` and `.closed_at`; a second close → 409 `no-open-reports` (two curators).
  - FR-014: a new report after a close is a new open row.
  - FR-013/D636: each of archive, PATCH with `status: 'archived'`, soft delete and reminder dismiss closes open reports as `card_removed` with the actor in the same transaction (roll back the removal and the reports stay open); restore and undelete don't reopen them.
  - FR-017: no mail is recorded and no push is queued by a submit or a close.
  - `report.close` events.
- [X] T020 [P] [US2] [int] apps/api/test/review.int.test.ts: `GET /decks/{id}/review/count` returns `reports` as distinct cards with open reports (two reports on one card count 1); closed reports are not counted (FR-009, FR-017).
- [X] T021 [P] [US2] [unit] apps/web/src/review/ReportsSection.test.tsx: a note holding `<a href>`/markup renders as literal text, with no link element (FR-005); empty state; buttons disabled offline.

### Implementation for User Story 2

- [X] T022 [US2] apps/api/src/services/reports.service.ts: `listForDeck` and `close`, gated on `item.publish` through the deck role like `review.service.reviewerDeck()`, plus `closeForRemoval(tx, itemId, actor)`, which records `report.close` with `card_removed`.
- [X] T023 [US2] apps/api/src/repositories/items.repo.ts: give `softDelete(id, at, events, inTx?)` an optional `inTx` hook like `update`.
  - apps/api/src/services/items.service.ts: `archive`, `update` with a `status: 'archived'` patch, and `remove` pass `reports.closeForRemoval` through `composeInTx`.
  - apps/api/src/repositories/reminders.repo.ts: `dismiss` gains an optional `inTx`, and apps/api/src/services/reminders.service.ts `dismiss` passes the same hook (research D636).
  - Restore and undelete stay unchanged.
  - The `softDelete` calls in `review.service.ts` discard proposals, which are never reportable, so they pass no hook.
- [X] T024 [US2] apps/api/src/routes/reports.ts: `GET /decks/{id}/reports` and `POST /items/{id}/reports/close` (contracts/curator-api.md), classified as `deck` in route-scope.ts.
  - packages/shared/src/schemas/ingest.ts: `reviewCountSchema` gains `reports`.
  - apps/api/src/services/review.service.ts: `count` returns `{ count, reports }`.
  - Run `pnpm api:openapi`.
- [X] T025 [US2] apps/web/src/api/reports.ts: `deckReportsQuery` plus a `closeReports` mutation that invalidates the reports list and the review count.
  - apps/web/src/api/review.ts: the count type.
  - apps/web/src/app/BottomBar.tsx `ReviewPill`: shows `count + reports`.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the current ReviewPill.
- [X] T026 [US2] apps/web/src/review/ReportsSection.tsx, rendered above the proposals by apps/web/src/routes/d.$slug.review.tsx for `can(role,'item.publish')`.
  - Copies the `review/ReviewQueue.tsx` / `ReviewCard` rows: card title with an "Open card" link (`deckHref`), its reports as plain text (reason label, note in an element with `dir="auto"`, time, reporter label inside `<bdi>`), and an action row with Fixed and Dismissed from `ui/buttons`.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with ReviewQueue.

**Checkpoint**: US1 + US2 form a complete member loop.

---

## Phase 4: User Story 3 - A visitor reports a problem on a public page (Priority: P2)

**Goal**: on a public communal deck, a visitor with no account reports a card through a no-JS form on the product domain or the deck's own domain, behind the honeypot, the per-IP limit and the per-deck ceiling.

**Independent Test**: open `/p/{slug}/i/{id}/report` without a session and submit; the thank-you page shows and the curator list shows "Visitor"; the honeypot stores nothing; the 6th submit from one IP in an hour → 429; a private card → 404; a Hebrew deck is RTL; the same on a deck host.

### Tests for User Story 3

- [X] T027 [P] [US3] [int] apps/api/test/public-report.int.test.ts. Cover:
  - FR-002/003: 404 parity with the card page for a non-public deck, a personal or shared deck, a private category, an archived card and a proposal; a signed-in member GET → 302 to the app.
  - FR-020: a filled `website` → 303 thank-you, no row, `report.submit` dropped · honeypot.
  - FR-019: per-IP limit → 429 page + `Retry-After` + `report` limiter label; deck ceiling → 429 page.
  - Invalid input → 400 with the input kept.
  - Success → 303 to `?sent=1`; row has `card_reports.from_visitor = true`, `card_reports.reporter_user_id` null, and no other columns (FR-022).
  - Every response is `Cache-Control: no-store` and never enters page-cache.
  - A session cookie sent with the POST is ignored (row still a visitor; D638).
  - FR-007: a Hebrew deck renders `dir="rtl"` with Hebrew copy.
  - The deck host `/i/{id}/report` behaves the same.
  - The public card page shows the link and never any report data (FR-008, SC-005).

### Implementation for User Story 3

- [X] T028 [US3] apps/api/src/services/reports.service.ts: `visitorForm(slug|deckHost, itemId)` and `visitorSubmit`.
  - Card through `public-deck.service` with `role = null`.
  - Order per contracts/public-form.md: honeypot, then per-IP limiter, visibility, validation, deck ceiling (`REPORT_VISITOR_DECK_DAILY_CAP` via `countVisitorSince`), insert.
  - Events carry the keyed `ipHash` only.
- [X] T029 [US3] apps/api/src/app.ts: a `report` anon limiter, `createAnonRateLimiter({ limit: REPORT_VISITOR_PER_IP_PER_HOUR })`.
  - apps/api/src/metrics/catalogue.ts: `LIMITERS` gains `report`.
  - docs/design/metrics.md: the label.
- [X] T030 [US3] apps/api/src/routes/public-pages.ts: `GET`/`POST /p/:slug/i/:itemId/report` and the deck-host `GET`/`POST /i/:itemId/report` (through `onDeckHost`).
  - Use the landing form helpers (`isFormPost`, `parseBody`, `clientIp`, `recordIpRefusal`).
  - PRG 303 to `?sent=1`; no-store headers from `public/responses.ts`; session credentials never read.
  - Classify the four routes as `anon` in route-scope.ts.
  - The routes stay behind the existing `/p/*` and deck-host `/i/*` page limiter in app.ts (so honeypot posts are bounded too); the `report` bucket is counted in addition.
- [X] T031 [US3] apps/api/src/public/pages.ts: the form, thank-you and limit pages, plus a "Report a problem" link on the card page built with `publicPath()`/`deckOrigin()`.
  - The honeypot is hidden from sight, keyboard (`tabindex=-1`) and assistive tech (`aria-hidden`), with `autocomplete=off`.
  - The note is escaped by `hono/html`.
  - apps/api/src/public/page-copy.ts: EN/HE copy, whole sentences.
  - Layout copies the landing waitlist form.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with /welcome.

**Checkpoint**: visitors can report. Curators see "Visitor" rows (US2).

---

## Phase 5: User Story 4 - The reporter hears back (Priority: P3)

**Goal**: a member whose report closed as Fixed sees a notice in Notifications for 14 days, only while they can still read the card, without lighting the bell.

**Independent Test**: close a member's report as Fixed and the member's Notifications shows it; the bell count is unchanged; Dismissed or Card removed shows nothing; after 14 days, or after losing access, it is gone.

### Tests for User Story 4

- [X] T032 [P] [US4] [int] apps/api/test/pending.int.test.ts. Cover:
  - `reportsFixed` contains the fixed report (contracts/pending-and-export.md);
  - not for dismissed or card_removed;
  - gone after 14 days (`REPORT_NOTICE_DAYS`), after the member leaves the deck, or when the card moves to a category they can't see;
  - capped by `PENDING_LIST_MAX`;
  - `report.notice` created or skipped (visitor, former_member, no_access) recorded at close.
- [X] T033 [P] [US4] [unit] apps/web/src/api/pending.test.ts: `bellState` ignores `reportsFixed`. apps/web/src/notifications/NotificationsScreen.test.tsx: a `reportsFixed` row renders with its card link.

### Implementation for User Story 4

- [X] T034 [US4] packages/shared/src/reminders/pending.ts: `pendingListSchema` gains `reportsFixed`.
  - apps/api/src/services/pending.service.ts: fill it from `reportsRepo.listFixedForMember`, with no early return before it (next to 063's `published` if merged).
  - apps/api/src/services/reports.service.ts `close`: record `report.notice` per member reporter when the outcome is `fixed`.
  - Run `pnpm api:openapi`.
- [X] T035 [US4] apps/web/src/notifications/NotificationsScreen.tsx: render `reportsFixed` rows copying the `comingUp` / 063 `published` entry rows (card title linking to the card, "fixed" copy from a `Record<Language,…>` record).
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the comingUp rows.

**Checkpoint**: all four stories work.

---

## Phase 6: Cross-cutting: retention, export, journey

- [X] T036 [P] [int] apps/api/test/prune-deleted-items.int.test.ts (new file): reports closed more than 90 days ago (`REPORT_RETENTION_DAYS`) are deleted, while open reports and recent closed ones stay; the summary log has `reportsPruned` (FR-015, D640).
- [X] T037 apps/api/src/jobs/prune-deleted-items.ts: call `reportsRepo.pruneClosedBefore(now - REPORT_RETENTION_DAYS)` and log `reportsPruned`.
- [X] T038 [P] [int] apps/api/test/account-export.int.test.ts and apps/api/test/account-erasure.int.test.ts:
  - export holds `reportsMade` with only the member's own reports;
  - erasing a reporter leaves the report with the "Former member" label;
  - erasing a curator nulls `card_reports.closed_by_user_id`;
  - deck exports contain no reports (FR-025, FR-008).
- [X] T039 packages/shared/src/account-export.ts gains `reportsMade` (contracts/pending-and-export.md); apps/api/src/repositories/account-export.repo.ts reads `reportsRepo.listMadeByMember`.
- [X] T040 [e2e:full] e2e/tests/full/report-a-problem.spec.ts:
  - a reader reports a card, the owner sees the pill count and closes it as Fixed, and the reader sees the notice;
  - a visitor submits the public form and gets the thank-you;
  - a filled honeypot stores nothing.
  - The over-limit case stays in T027 only: the e2e stack shares one address, so the limiter makes it depend on test order.

---

## Phase 7: Close-out

- [X] T041 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int` and `pnpm budget` (web chunks touched).
- [X] T042 `pnpm test:e2e --grep @full` passes for report-a-problem.spec.ts.
- [X] T043 [P] docs/design/card-lifecycle.md: a Reports section with routing, closing and retention; the FR-024 alert thresholds from plan § Accountability, each with the log query that reads it until K3 wires the rules; and Deviations from implementation-notes.md. docs/design/public.md: one line linking the visitor form.
- [X] T044 [P] docs/adr.md: ADR-097 (D631, D632, D634, D638, D639). docs/architecture.md: one index row and at most one line in the area summary (stays < 250 lines).
- [X] T045 [P] CLAUDE.md ground rule: one line for "Reports" (own table, curators only, visitor form only through `public-deck.service`).
- [X] T046 PLAN.md Phase 14 item 2 link (already present); tick community-go-list.md E3b on merge and log deviations in its Progress log.
- [X] T047 Run the quickstart.md validation scenarios.
- [ ] T048 Run `/speckit-converge` until it reports Converged, then `/ponytail:ponytail-review`.

---

## Dependencies & Execution Order

- **Phase 1** blocks every story.
- **US1 (Phase 2)** comes first; it is the MVP.
- **US2 (Phase 3)** uses US1's service and route files. Run it after US1, because the same files (reports.service.ts, routes/reports.ts) are touched.
- **US3 (Phase 4)** depends on Phase 1 and on US2 for curators to see visitor rows. Its code is independent of US1.
- **US4 (Phase 5)** depends on US2's `close`.
- **Phase 6**: T036/T037 and T038/T039 can run any time after Phase 1. T040 runs after US1–US4.
- **Close-out** comes last.

## Parallel examples

- Phase 1: T003, T004/T005, T007 and T008 run in parallel after T001/T002.
- US1: T010, T011 and T015 in parallel. Then T012 → T013 → T014 → T016 → T017; T018 after T016.
- US2: T019, T020 and T021 in parallel before T022–T026.
- US3: T027 before T028–T031. T029 runs in parallel with T028.
- Phase 6: T036 and T038 run in parallel.

## Implementation strategy

1. MVP = Phase 1 + US1 + US2, the member reporting loop. It can ship on its own, behind nothing.
2. Add US3 (visitors), then US4 (notice), then Phase 6 and close-out.
3. Each story's checkpoint is its Independent Test above.

## Phase 8: Convergence

- [X] T049 Preselect "Wrong or outdated" in a fresh apps/web/src/cards/ReportSheet.tsx, so a report takes three taps from the card (More, Report a problem, Send) per SC-001 (partial)
