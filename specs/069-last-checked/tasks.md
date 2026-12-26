---

description: "Tasks for 069 Last checked date"
---

# Tasks: Last checked date

**Input**: Design documents from `specs/069-last-checked/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: re-check D687–D695 and migration number `0045` against main (plan § Settle before starting). No env var or dependency.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: full, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US3 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the column, the shared rule and the field in every answer. All stories read these.

- [X] T001 Column for data-model.md `Item.lastCheckedAt` in packages/db/src/schema/items.ts, generated migration packages/db/migrations/0045_*.sql and hand-written packages/db/migrations/down/0045_*.down.sql. Leave the `items_set_updated_at` trigger alone (D687). Run the migration round trip.
- [X] T002 [P] New packages/shared/src/last-checked/index.ts, exported as `./last-checked` in packages/shared/package.json, without zod: data-model.md `LastChecked.staleMonths`, `LastChecked.checkable`, `LastChecked.cutoff`, `LastChecked.due` and `LastChecked.month`, and the month check for data-model.md `ImportDraft.asOf` with its turn into a date (D688, D689, D693). The moment "now" is always a parameter.
- [X] T003 [P] [unit] packages/shared/src/last-checked/index.test.ts: cut-off on an ordinary day, from 31 August and across a year; exactly at the cut-off is not due, a millisecond before is; check date wins over publish date; neither date is not due; each excluded type; month text in English and Hebrew for the first and last moment of a UTC month; months `2000-01`, `1999-12`, the current one, the next one, `2026-13`, `2026-3`, `2026-03-01`. Depends on T002.
- [X] T004 The field in every answer: data-model.md `Item.lastCheckedAt` in packages/shared/src/schemas/item.ts and data-model.md `PublicItem.lastCheckedAt` in schemas/public.ts, filled in apps/api/src/lib/mappers.ts and services/public-dtos.ts. No create, edit or share schema gets it. Fix the typed fixtures (apps/web/src/test/fixtures.ts, editor/EditorPreview.tsx). Run `pnpm api:openapi`. Depends on T001.

**Checkpoint**: cards carry the date, always empty.

---

## Phase 2: User Story 1 - Confirm a card and let readers see it (Priority: P1) 🎯 MVP

**Goal**: "Still correct" sets the date; members and visitors see the month.

**Independent Test**: press it on a published card in a public deck, see the month as a member and on the public page, edit the title, see the month stay.

### Tests for User Story 1 (write first)

- [ ] T005 [US1] [int] apps/api/test/last-checked.int.test.ts, the mark per contracts/last-checked-api.md: existing cards answer null; each role with `item.publish` succeeds with the server's time, each other role gets 403, the same for a card in a category hidden from them, a stranger 404, signed out 401; proposal and archived 409, deleted 404, each excluded type 422; publish date and `updatedAt` unchanged; one activity row with actor and field, a second press on the same UTC day writes neither date nor row, one on the next day does; two presses at the same moment both succeed and leave one row; a card archived between the read and the write answers 409 and is not marked; the deck's public pages are purged after a mark and not after a repeat. Depends on T004.
- [ ] T006 [US1] [int] Same file: the date survives edit, archive, restore, delete, undelete and link check, and publishing leaves it empty; `lastCheckedAt` sent to the create, edit and share routes is refused or ignored as those schemas do today and never stored; the public card answer has exactly its previous keys plus `lastCheckedAt`. Depends on T005.
- [ ] T007 [P] [US1] [unit] apps/web: cards/Card.test.tsx and browse/sections/CardSource.test.tsx (month in English and Hebrew; nothing when null or when the field is missing, as in a cached card); cards/CardActionBar.test.tsx (on the bar when due and nothing else has the place, otherwise in "More actions"; absent without `item.publish`, for excluded types, proposals, archived and deleted cards; explained when offline). apps/api/src/public/render-item.test.ts: the line in both languages, none when null. Depends on T002, T004.
- [ ] T008 [P] [US1] [unit] apps/web/src/api/still-correct.test.ts: success updates the open card and refreshes the lists through `applyUpdatedItem`; a failure shows the usual message and changes nothing. Model: api/link-checks.test.ts. Depends on T004.

### Implementation for User Story 1

- [ ] T009 [US1] Log field: data-model.md `ItemEvent.changes` in packages/shared/src/events/constants.ts, apps/api/src/events/diff-fields.ts (compared like `verifiedAt`, with its unit test) and the label "last checked date" in apps/web/src/events/event-copy.ts (D691). Depends on T004.
- [ ] T010 [US1] `markStillCorrect` in apps/api/src/services/items.service.ts and `lastCheckedAt` in the patch of `items.repo.update`: right, then type, then in one transaction lock the row (as `lockProposal` does), decide state and the same-day rule on it, write date and activity row; `purgeDeck` after the commit, only when something was written (D690). Route `POST /items/{id}/still-correct` in routes/items.ts, classified `deck` in access/route-scope.ts, and a request in apps/api/api.http. Run `pnpm api:openapi`. Model: `linkCheckRoute`. Depends on T005, T009.
- [ ] T011 [P] [US1] Public line in apps/api/src/public/render-item.ts with an English and a Hebrew sentence in page-copy.ts, month from `LastChecked.month`. Sibling: the page's muted lines. Screenshots of the public page: phone 412 px and desktop 1280 px, light and dark, plus 360 px, one in Hebrew. Depends on T004, T007.
- [ ] T012 [P] [US1] The date in the app: own line above the footer in apps/web/src/cards/Card.tsx (copy in card-copy.ts) and a line in browse/sections/CardSource.tsx (copy with its siblings), month from `LastChecked.month` (D695). Siblings: the card's footer text and the full view's time lines. Tokens and logical properties only. Screenshots: phone 412 px and desktop 1280 px, light and dark, plus 360 px, of the card with every footer item set, one in Hebrew. Depends on T004, T007.
- [ ] T013 [US1] "Still correct" in apps/web/src/cards/CardActionBar.tsx with the existing check icon, copy and toast in items/items-copy.ts (English, Hebrew), new mutation apps/web/src/api/still-correct.ts. Place by `LastChecked.due` (D695). Sibling: "Check again" for a flagged link. Screenshots: phone 412 px and desktop 1280 px, light and dark, plus 360 px, bar and open menu, one in Hebrew. Depends on T008, T010, T012.

**Checkpoint**: US1 works alone.

---

## Phase 3: User Story 2 - Work through the cards to check (Priority: P2)

**Goal**: a list per deck of the cards that are due, oldest first.

**Independent Test**: cards checked 7, 8 and 5 months ago and one published a year ago: year, 8, 7. Confirm the first and see it leave.

### Tests for User Story 2 (write first)

- [ ] T014 [US2] [int] apps/api/test/last-checked.int.test.ts, the list per contracts/last-checked-api.md: exact members and order for a mix of check dates, publish dates and equal dates; none of the excluded types, proposals, archived, deleted, or cards in a category the role can't see; paging with a small limit reaches every card once, also when cards already read are marked between pages; an edit keeps a card in, a mark takes it out; other filters combine, an excluded `type` gives an empty page; 400 for every other status, `deleted` and `upcoming` included, or a malformed cursor, 403 without `item.publish`, 404 for a stranger. Depends on T006.
- [ ] T015 [P] [US2] [unit] apps/web/src/ui/deck-views.test.ts: the entry follows "Links to check", only with `item.publish`, a plain label with no number. Update the route lists' own tests (i18n/reader-frame, analytics catalogue) and api/item-lifecycle.test.ts for the new filter: an archived or deleted card leaves the cached list at once, any other change replaces it where it is.

### Implementation for User Story 2

- [ ] T016 [US2] data-model.md `ItemListQuery.flag` in packages/shared/src/schemas/item.ts; `listToCheck` in apps/api/src/repositories/items.repo.ts with the cut-off as a parameter and data-model.md `ItemListQuery.toCheckOrder`; dispatch and rights in services/items.service.ts, before the `deleted` and `upcoming` branches, which would otherwise answer first (D692). Run `pnpm api:openapi`. Model: `listLinkFlagged`. Depends on T014.
- [ ] T017 [US2] The view: apps/web/src/routes/d.$slug.to-check.tsx (regenerate routeTree.gen.ts), the filter in api/query-keys.ts and api/item-lifecycle.ts (replace in place as `upcoming` does, because this list ascends and the default placement is newest first), the entry in ui/deck-views.ts, ui/chip-order.ts and deck-header/DeckHeader.tsx, the empty text in items/empty-copy.ts (English, Hebrew), and the route in i18n/reader-frame.ts and analytics/catalogue.ts. Sibling: everything "Links to check" has. Screenshots: phone 412 px and desktop 1280 px, light and dark, plus 360 px: open menu, list, empty list, one in Hebrew. Depends on T013, T015, T016.

**Checkpoint**: US1 and US2 work without the import.

---

## Phase 4: User Story 3 - Import notes with their real age (Priority: P2)

**Goal**: an import states the month per card; it stays with the card.

**Independent Test**: import a sections file and a CSV with months, publish, see each month; a bad month is refused with its reason.

### Tests for User Story 3 (write first)

- [ ] T018 [P] [US3] [unit] packages/shared/src/import/parse-sections.test.ts, parse-notes.test.ts (CSV), to-draft.test.ts and schemas/import.test.ts: `as-of`, `as of` and other letter cases; an empty CSV cell is none; the row error of the contract for a malformed, future or too old month, for an empty or repeated field in a section; `as of:` in the body of a card, and another line with a space before its colon among the fields, stay text; the month reaches the draft unchanged; the request schema refuses the same months and still refuses unknown keys, and one loaded schema accepts a new month once the clock passes into it. apps/web/src/import/preview-rows.test.ts: a row with a bad month stays marked and unticked after its title is edited. import/dry-run.test.ts: a bad month is listed as a problem. Depends on T002.
- [ ] T019 [US3] [int] apps/api/test/last-checked.int.test.ts: an import with a month stores the first day at 00:00 UTC on the proposal and keeps it at publish, one by one and in bulk; an old one is then in the list; a bad month refuses the request, writes nothing and is counted as `invalid_row`; a role that may not import can't set a date; applying a proposal replaces the card's date with its own, also an older one, logs the field, and keeps the card's date when it has none; an event updated by a dated text proposal gets no date. Depends on T014.

### Implementation for User Story 3

- [ ] T020 [US3] Parser: data-model.md `ImportRow.asOf` in packages/shared/src/import/constants.ts, note-row.ts, parse-sections.ts and parse-csv.ts, and the request field data-model.md `ImportDraft.asOf` in to-draft.ts and schemas/import.ts, both through the check of T002, for the row inside `rowError` (D693). Run `pnpm api:openapi`. Depends on T018.
- [ ] T021 [US3] Server: carry the month from apps/api/src/ingest/import-rows.ts through services/ingest.service.ts and ingest/propose.ts to the new card, and copy a proposal's date in `mergeProposalPatch` under the rule of data-model.md "Who writes it" (apps/api/src/review/review-helpers.ts, with its unit test). Model: how `cover` travels. Depends on T019, T020.
- [ ] T022 [US3] Preview and command line: the month in apps/web/src/import/ImportPreviewRow.tsx through `LastChecked.month`, and the field in the usage text of apps/api/scripts/lib/import-notes-cli.ts. Sibling: how a row shows its categories. Screenshots of the preview with one good and one bad month: phone 412 px and desktop 1280 px, light and dark, plus 360 px. Depends on T020.

**Checkpoint**: an imported month reaches the card, the list and the public page.

---

## Phase 5: Close-out

- [ ] T023 [e2e:full] e2e/tests/full/last-checked.spec.ts: an owner imports a sections file with an old month and publishes; the card shows the month and is in "Cards to check"; "Still correct" takes it out without a reload; its page shows this month, also after an edit; a visitor sees it on the public page; a reader has neither the entry nor the action. Second test: the Hebrew deck at 360 px has no sideways scroll in the list, on the card and on the public page. Models: links.spec.ts, import-sections.spec.ts. Depends on T017, T021.
- [ ] T024 [P] Docs: the date and the mark in docs/design/card-lifecycle.md, the column in data-model.md, the field in ingestion.md, the public line in public.md, the log field in activity-log.md, the view in web-pwa.md (all under docs/design/); the import field in README.md; one ground-rule line in CLAUDE.md.
- [ ] T025 Run quickstart.md, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:int`, the `@full` specs touched here, and `pnpm build:web && pnpm budget`. Copy deviations to docs/design/card-lifecycle.md. Update PLAN.md Phase 10 and E4 in the Tracking section of community-go-list.md. Depends on all.

---

## Dependencies & Execution Order

- **Foundational** (T001, T002 → T004) blocks every story. T003 needs only T002.
- **US1** needs Foundational. **US2** needs the mark from US1 for its web part. **US3** needs Foundational; its list check needs US2.
- last-checked.int.test.ts is edited by T005, T006, T014, T019 in that order. items.service.ts by T010, T016. schemas/item.ts by T004, T016.
- `pnpm api:openapi` runs in T004, T010, T016 and T020, never in parallel.

## Parallel Example: User Story 1

```text
T007 web and public page tests | T008 mutation test | T009 log field
then T011 public line | T012 card line, while T010 adds the route → T013 action
```

## Implementation Strategy

1. Foundational, then US1: a date that can be renewed and seen (MVP).
2. US2 list, then US3 import.
3. Close-out: e2e, docs, full run. One PR.
