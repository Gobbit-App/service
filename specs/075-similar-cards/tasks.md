---

description: "Tasks for 075 Similar cards"
---

# Tasks: Similar cards

**Input**: Design documents from `specs/075-similar-cards/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: an embedding provider key for T008. Re-check D776–D787 and ADR-107 against main. No migration, env var or dependency.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: full, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US4 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[search]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the one read that every story uses.

- [ ] T001 packages/shared/src/search/: `SimilarResponse` from the existing item schema (data-model.md `Similar.data`) and, in constants.ts, `SIMILAR_MAX` (data-model.md `Similar.max`) and `SIMILAR_MAX_DISTANCE` (data-model.md `Similar.maxDistance`). Until T008 the last one holds the placeholder that data-model.md allows, with the comment "not measured, see T008".
- [ ] T002 [int] apps/api/test/similar.int.test.ts (write first, fails until T005), with vectors from `axisVector` so that it does not depend on the cut-off's value: order, ties and limit (data-model.md `Similar.data`); each part of data-model.md `Similar.eligible` and `Similar.excludedTypes`, for every role, with a private category, an archived, deleted, proposed and unrevealed card and another deck; a filtered card takes no slot; with more than `Similar.max` close cards, the nearest ones are returned; a reminder, event and survey as the source; each case of data-model.md `Similar.source`; 400, 401 and 404 per contracts/similar-api.md; all empty answers identical; a session on a deck's own domain gets that deck's card and not another deck's; an embedder that throws is never called; the decision record per data-model.md `SimilarDecision.event`, `SimilarDecision.outcome`, `SimilarDecision.reason` and `SimilarDecision.fields`, asserting that no other key is present. Models: search.int.test.ts, scoped-session.int.test.ts. Depends on T001.
- [ ] T003 `similar()` in apps/api/src/repositories/search.repo.ts per plan § Design notes (Query), data-model.md `Similar.eligible` and `Similar.excludedTypes`: reuse `baseWhere`, `loadInOrder` and the transaction settings of `hybrid`; return also whether the source has a vector of the current model. Depends on T001.
- [ ] T004 `similar(user, itemId)` in apps/api/src/services/search.service.ts: load the source as `items.service` does for a read (data-model.md `Similar.source`), map with `toDtos`, and record the decision (data-model.md `SimilarDecision.event`, `SimilarDecision.outcome`, `SimilarDecision.reason`, `SimilarDecision.fields`; D780). Depends on T003.
- [ ] T005 Route `GET /items/{id}/similar` in apps/api/src/routes/items.ts per contracts/similar-api.md, classified `deck` in access/route-scope.ts (covered by route-scope.test.ts). Run `pnpm api:openapi`. T002 passes. Depends on T002, T004.

**Checkpoint**: the API answers, with an unmeasured cut-off.

---

## Phase 2: User Story 2 - Only good suggestions, otherwise nothing (Priority: P1) 🚧 Gate

**Goal**: a measured cut-off that meets SC-002. First, because nothing else is worth building without it.

**Independent Test**: the labelled set passes `SimilarEval.gate`.

- [ ] T006 [P] [US2] packages/db/test/fixtures/similar-cards.ts: cards and labels per data-model.md `SimilarEval.cards` and `SimilarEval.labels`. Commit it before T008 runs, so the labels can't follow the results.
- [ ] T007 [US2] [search] apps/api/test/similar-eval.search.test.ts: load the set into a deck, ask the service for every card as the deck's owner, and assert data-model.md `SimilarEval.gate`. Vectors come from packages/db/test/fixtures/similar-embeddings.json through the cached embedder. Print the three figures and, per source, the distance of its farthest `related` and nearest other card. Model: search-eval.search.test.ts, except that missing vectors fail. Depends on T005, T006.
- [ ] T008 [US2] Run `pnpm test:search:update similar-eval` with a provider key, commit similar-embeddings.json, and set data-model.md `Similar.maxDistance` in packages/shared/src/search/constants.ts from the printed distances, with the comment it asks for. Record the figures and the chosen value in implementation-notes.md. **Stop and report as blocked** if there is no key, or as a spec issue with the distances if no value passes data-model.md `SimilarEval.gate`; do not change labels, the gate or the design. Depends on T007.

**Checkpoint**: SC-002 holds. Only now start the screens.

---

## Phase 3: User Story 1 - Jump to similar cards from Browse and come back (Priority: P1) 🎯 MVP

**Goal**: pill, similar view, one Back to the same place.

**Screenshots** in this phase and the next use test cards in the local app, with real suggestions when a provider key is set, else with the `/similar` answer given by Playwright's `page.route`.

**Independent Test**: with suggestions mocked for one card, open them, move to the last, go back once, and find the same card, category and neighbours.

### Tests for User Story 1 (write first)

- [ ] T009 [P] [US1] [unit] apps/web/src/api/item-lifecycle.test.ts, favorites.test.ts, persist.test.ts: with a list under data-model.md `SimilarFilter`, a favourite patches it; an archived, deleted or unpublished card leaves it; an edited card keeps its position; a deck-wide refresh reaches it; it is never persisted.
- [ ] T010 [P] [US1] [unit] apps/web/src/browse/browse-layer.test.ts: the two values of data-model.md `BrowseLayer` are read from, added to and removed from history state; an unknown value is no layer.
- [ ] T011 [P] [US1] [unit] apps/web/src/browse/BrowseScreen.test.tsx: the pill appears after the card settles and its lookup has data; not for a passed card, and not on the next card when the answer is late; not with an empty, failed, pending or paused lookup, with no text left in the document; not under a hint, a layer, the notice or the end page; not for a card that isn't published. Use `findBy*`.
- [ ] T012 [P] [US1] [unit] apps/web/src/browse/SimilarView.test.tsx: the transitions of data-model.md "Similar view states"; the starting card stays fixed when the deck refreshes; no pill, no end page and no return entry inside; the address and the remembered place don't change; full view has no category links; announcements of contracts/similar-api.md on opening, moving and returning; focus on the heading, then back on the pill; Hebrew copy.

### Implementation for User Story 1

- [ ] T013 [US1] apps/web/src/api/similar.ts, query-keys.ts, item-lifecycle.ts, persist.ts, items/empty-copy.ts (type only): query options and cache behaviour per data-model.md `SimilarFilter`, D784, D785 and plan § Design notes (Cache). No retry, no interval, fresh for five minutes. T009 passes. Depends on T005, T008, T009.
- [ ] T014 [US1] apps/web/src/browse/BrowseStack.tsx, browse-layer.ts and FullView.tsx: `end` may be null, `StackCurrent.settled`, data-model.md `BrowseLayer`, optional `onCategory` (D782). Browse behaves as before. T010 passes. Depends on T008, T010.
- [ ] T015 [US1] Pill in apps/web/src/browse/BrowseScreen.tsx, browse-copy.ts and browse.css per D781, plan § Design notes and the screen contract, through `ui/buttons` with the `layers` icon. Siblings: `.browse__notice` and CategoryBanner.tsx for place, BrowseDock.tsx for surface. T011 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the dock; also 320 px in Hebrew with the largest text size, a tall card scrolled to its end (the pill covers no text), and a card without suggestions next to the same screen on main (identical). Depends on T013, T014.
- [ ] T016 [US1] apps/web/src/browse/SimilarView.tsx with its layers in BrowseScreen.tsx, browse-copy.ts and browse.css per D782, D783, D785 and plan § Design notes (Similar view, Focus). Siblings: TopBar.tsx, FullView.tsx. T012 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with Browse; also Hebrew at 320 px. Depends on T012, T015.

**Checkpoint**: US1 works in the app with real suggestions.

---

## Phase 4: User Story 3 - Carry on reading from an open card (Priority: P2)

**Goal**: the list at the end of a card's page.

**Independent Test**: open a card with known neighbours by address, open one from the list, go back.

- [ ] T017 [P] [US3] [unit] apps/web/src/items/SimilarCards.test.tsx: title, type and order; the title isolated; links carry the page's checked `back` and nothing else; nothing at all in the document when empty, failed, pending, paused, or for a card that isn't published; Hebrew copy.
- [ ] T018 [US3] apps/web/src/items/SimilarCards.tsx, used last in apps/web/src/routes/i.$itemId.tsx (D786, screen contract), rows through `NavLink`. Sibling: the rows of saved/SavedScreen.tsx, same classes. T017 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with Saved; also Hebrew titles in an English page and the longest title at 320 px. Depends on T013, T017.

**Checkpoint**: both places work.

---

## Phase 5: User Story 4 - Know whether it helps (Priority: P3)

**Goal**: one event for each opening, with the place only.

**Independent Test**: with statistics allowed each opening is counted once; refused, nothing is sent.

- [ ] T019 [P] [US4] [unit] packages/shared/src/analytics/events.test.ts: data-model.md `SimilarEvent` keeps its channel and drops a card, a deck, a type and a count. Extend browse/SimilarView.test.tsx and items/SimilarCards.test.tsx: one event per opening, none on moving between suggestions, returning from full view or reload.
- [ ] T020 [US4] data-model.md `SimilarEvent` in packages/shared/src/analytics/events.ts, sent with `trackContent` when the pill is activated (browse/BrowseScreen.tsx) and when a row is followed (items/SimilarCards.tsx) (D787). Read the permission text in packages/shared/src/analytics/privacy.ts against the final event (FR-024): D787 expects no change; if a sentence is no longer true, stop and flag it. T019 passes. Depends on T016, T018, T019.

---

## Phase 6: Close-out

- [ ] T021 [e2e:full] e2e/tests/full/similar-cards.spec.ts, with the `/similar` answers given by `page.route` from cards the test made: Browse inside a category, rest, open, move to the last, device Back, and the same card and next card as before; full view and back; favourite a suggestion; a card without suggestions shows nothing; reload in the similar view; on a card page follow a row, Back, and the page's back link to Saved. Models: browse-rework.spec.ts, saved.spec.ts. Depends on T016, T018.
- [ ] T022 [P] Docs: the similar view and pill in docs/design/browse-mode.md; the query, the cut-off and how to measure it again, and the `items.similar` record with its reasons and why it has no actor id, in docs/design/search.md; in README.md's `EMBEDDING_MODEL` row, that a new model needs a new cut-off; the sixth content event and its amended rule in docs/design/web-pwa.md; ADR-107 in docs/adr.md with its row, and at most one line, in docs/architecture.md; the analytics count ("five content events", "on mutation success only") and one ground rule in CLAUDE.md. Depends on T008.
- [ ] T023 Measure SC-004 and the API time of plan § Performance Goals as in quickstart.md § Measure, and record both in implementation-notes.md. Over target: stop and flag it with the query plan. Depends on T016, T018.
- [ ] T024 Run quickstart.md, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:int`, `pnpm test:search`, the `@full` spec, and `pnpm build:web && pnpm budget`. Copy deviations to docs/design/browse-mode.md and search.md. Add the feature to PLAN.md, with two follow-ups for the maintainer: look at suggestions in the staging community deck before production, and read SC-006 after 30 days. Depends on all.

---

## Dependencies & Execution Order

- **Foundational**: T001 → T002 and T003 → T004 → T005.
- **US2** is a gate: T008 blocks Phase 3 and everything after it, its tests included.
- **US1** then **US3** (needs only T013 of US1), then **US4**.
- BrowseScreen.tsx is edited by T015, T016, T020 in that order; SimilarView.test.tsx by T012, T019; SimilarCards.test.tsx by T017, T019.

## Parallel Example: User Story 1

```text
T009 cache tests | T010 layer tests | T011 pill tests | T012 view tests
then T013 query and cache | T014 stack and layers → T015 pill → T016 view
```

## Implementation Strategy

1. Foundational and the gate. If the gate fails, stop: only the read route and the labelled set exist, and no screen has changed.
2. US1: the MVP.
3. US3, US4, close-out. One PR.
