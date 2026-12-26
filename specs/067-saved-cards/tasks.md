---

description: "Tasks for 067 Saved cards"
---

# Tasks: Saved cards

**Input**: Design documents from `specs/067-saved-cards/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: re-check D668–D676 against main (plan § Settle before starting). No migration, env var or dependency.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: full, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US3 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the contract and the one read that every story uses. The query is one statement, so access and filters are built here and proven per story.

- [X] T001 Shared module packages/shared/src/saved/index.ts, exported as `./saved` in packages/shared/package.json: labels and strict schemas for data-model.md `SavedLabel`, `SavedCard.itemId`, `SavedCard.title`, `SavedCard.type`, `SavedCard.labels`, `SavedCard.deck`, `SavedQuery.label`, `SavedQuery.cursor`, `SavedQuery.limit`, `SavedPage.data`, `SavedPage.nextCursor`. Build them from `REACTION_KINDS`, the deck schema, the card type enum and the pagination helpers; no copies.
- [X] T002 [P] [unit] packages/shared/src/saved/index.test.ts: label order; an unknown label refused; empty and repeated `labels` refused (data-model.md `SavedCard.labels`); an extra key (such as a mark date) refused. Depends on T001.
- [X] T003 apps/api/src/repositories/saved.repo.ts: one query for a list of (deck, role) pairs, the caller, optional label, cursor and limit, following data-model.md `Saved.eligible`, `Saved.markedAt` and `Saved.order` (D669, D670). Start from the caller's rows in `favorites` and `item_reactions` (`union all`), group per card before filtering by label, and apply `byRole`, `itemHasVisibleCategory` and `itemRevealedWhere` from access/visibility.ts. Return no rows without querying when the pairs are empty. Model: `visibleItems` in repositories/account-export.repo.ts. Depends on T001.
- [X] T004 apps/api/src/services/saved.service.ts, wired in services/index.ts: decks from `decks.listForUser`, narrowed to the session's deck as in services/pending.service.ts (data-model.md `Saved.reach`); one row over the limit decides `nextCursor`; deck fields through `toDeckDto`. Depends on T003.
- [X] T005 Route `GET /me/saved` in apps/api/src/routes/saved.ts per contracts/saved-api.md, registered in app.ts and classified `scoped-ok` in access/route-scope.ts (covered by route-scope.test.ts). Run `pnpm api:openapi`. Model: `/me/pending` in routes/notifications.ts. Depends on T004.
- [X] T006 apps/web/src/api/saved.ts and a `saved` key in api/query-keys.ts: one infinite query per label, persisted under `me`, refetched on every opening of the page and sending data-model.md `SavedList.pageSize` (D674). Import only types from `@gobbit/shared/saved`. Model: `itemsQuery`. Depends on T005.

**Checkpoint**: the API answers; the page can start.

---

## Phase 2: User Story 1 - Find a marked card without knowing its deck (Priority: P1) 🎯 MVP

**Goal**: one page with every marked card, opened from the menu, leading to the card and back.

**Independent Test**: a member of two decks favorites a card in one and marks one useful in the other, sees both under Saved with their deck names, and opens each.

### Tests for User Story 1 (write first)

- [X] T007 [P] [US1] [int] apps/api/test/saved.int.test.ts: cards from two shared decks and the personal deck in one list; a card with two labels once, with both, in display order; latest mark first, equal dates by id; paging with a small limit over equal dates reaches every card once; an edited card keeps its place with the new title; another member's marks never appear; no marks and no decks give an empty page; 401 signed out; 400 for a bad cursor, label and limit. Model: reactions.int.test.ts.
- [X] T008 [US1] [int] Same file: with an active custom domain, the deck's card is listed on the main domain with its domain; a session on the deck's domain lists only that deck's cards; after the domain has failed, the row carries what the deck list carries for that deck. Model: scoped-session.int.test.ts. Depends on T007.
- [X] T009 [P] [US1] [unit] apps/web/src/saved/saved-search.test.ts and app/back-target.test.ts: data-model.md `SavedSearch.label` accepts its labels and treats anything else as absent; data-model.md `CardSearch.back` accepts its four values and treats anything else as absent (another path, an absolute URL, `//host`, an extra parameter, an unknown label, a non-string); a card with a valid value goes back to it, without one to its deck.
- [X] T010 [P] [US1] [unit] apps/web/src/app/deck-menu-actions.test.ts: "Saved" after Settings in English and Hebrew; find entries by key instead of position. apps/web/src/app/host.test.ts: a deck host serves `/saved` itself.
- [X] T011 [P] [US1] [unit] apps/web/src/saved/SavedScreen.test.tsx: a row shows title, type, deck and labels, with title and deck name isolated; a same-domain row links to the card with `back`; a custom domain row links to the card's address there, a plain click calls the hand-off with the card as next page, a modified click is left to the browser; empty, loading, failed (retry) and failed next part (rows stay, "Load more" stays); offline with data (note) and without (needs a connection); opening the page again within the stale time still asks again, and a row missing from the fresh answer goes.

### Implementation for User Story 1

- [X] T012 [P] [US1] New apps/web/src/saved/saved-search.ts: the web's one label list, typed against `SavedLabel` so a missing label fails typecheck (no value import from the zod module), with the checks for data-model.md `SavedSearch.label` and `CardSearch.back` (data-model.md). In routes/i.$itemId.tsx call the second from `validateSearch`; in app/back-target.ts use it for the card's back target, and in the route use that one target for the header and for `onDone` after archive or delete (D672); without a valid value both stay the deck. Do not widen app/return-path.ts.
- [X] T013 [US1] apps/web/src/saved/SavedScreen.tsx, saved/saved.css and routes/saved.tsx (regenerate routeTree.gen.ts): header, list and rows, more rows on scroll with a "Load more" button, and the empty, error and offline states. Siblings: notifications/NotificationsScreen.tsx and notifications.css (list, row and offline classes reused; saved.css holds only what they lack), items/ItemList.tsx for loading more, items/empty-copy.ts for tone. Labels on a row are small chips reading Favorite, Liked, Useful. Register `/saved` in analytics/catalogue.ts and in the English routes of i18n/reader-frame.ts (extend reader-frame.test.ts) in the same task, because both lists must name every route. Rows of decks with a domain use app/handoff.ts as the deck list does (D673). Read docs/design/ui-system.md. Screenshots: phone 412 px and desktop 1280 px, light and dark, plus 360 px, with a three-label row, a long Hebrew title and a long deck name, compared with the sibling. Depends on T006, T011, T012.
- [X] T014 [US1] Menu entry in apps/web/src/app/deck-menu-actions.ts ("Saved" / "שמורים", existing star icon, after Settings); `/saved` in app/host.ts pass-through. Screenshots of the open menu: phone 412 px and desktop 1280 px, light and dark, plus 360 px, and one in Hebrew; sibling: its neighbour entries. Depends on T010, T013.

**Checkpoint**: US1 works alone, with All only.

---

## Phase 3: User Story 2 - Narrow the list to one label (Priority: P2)

**Goal**: All, Favorites, Liked and Useful, kept in the address.

**Independent Test**: three cards, one per label: one under each filter, three under All.

### Tests for User Story 2 (write first)

- [X] T015 [US2] [int] apps/api/test/saved.int.test.ts: each label lists exactly its cards, ordered by that label's date even when another mark is newer; rows still carry all labels; paging under a filter reaches every card once. Depends on T008.
- [X] T016 [US2] [unit] apps/web/src/saved/SavedScreen.test.tsx: four filters in order in a labelled group, All pressed by default; picking one changes the address without a new history entry; an unknown label shows All (data-model.md `SavedSearch.label`); empty text names the picked label and how a card gets it; a row's `back` carries the filter; no control to add, rename or remove a label. Depends on T011.

### Implementation for User Story 2

- [X] T017 [US2] Filters in apps/web/src/saved/SavedScreen.tsx and saved.css, search value in routes/saved.tsx (data-model.md `SavedSearch.label`). Sibling: the chip row of admin/WaitlistScreen.tsx (`button.chip` with `aria-pressed`, wrapping row). Screenshots: phone 412 px and desktop 1280 px, light and dark, plus 360 px, one filter picked, one filter empty. Depends on T013, T016.

---

## Phase 4: User Story 3 - The list follows access and marks (Priority: P2)

**Goal**: only what the member can read now, only what is still marked.

**Independent Test**: mark a card, lose access to its deck, see it gone; regain access, see it again.

### Tests for User Story 3 (write first)

- [X] T018 [US3] [int] apps/api/test/saved.int.test.ts, under All and under a label: a card disappears after leaving the deck, being removed, a move to a category the role can't see, archive, delete and deck deletion, and returns with the same labels when access or the card returns; proposed cards and unrevealed reminders never appear; a caller who is an owner in one deck and a reader in another gets each deck's own rule, never the wider one; a hidden card between two visible ones leaves no short page and no other sign in the answer; a card with one mark taken back is gone, with one of two it stays under the other. Depends on T015.
- [X] T019 [P] [US3] [unit] apps/web/src/api/favorites.test.ts, api/reactions.test.ts and api/item-lifecycle.test.ts: every Saved list is invalidated once the change settles, on success and on failure; for the lifecycle, after each of its four actions and not before the request has finished.

### Implementation for User Story 3

- [X] T020 [US3] Invalidate the `saved` key when `useToggleFavorite` (apps/web/src/api/favorites.ts) and `useSetReaction` (api/reactions.ts) settle, and in `invalidateAfterLifecycle` (api/item-lifecycle.ts), which archive, restore, delete, undelete and the toast's Undo all go through (D674). Depends on T006, T019. The story is done when T018 passes too; a failure there is a fault in T003 or T004 and is fixed there.

---

## Phase 5: Close-out

- [X] T021 [P] Offline sentence in apps/web/src/ui/ui-copy.ts, English and Hebrew (D676), with ui/StatusViews.test.tsx and the assertion in e2e/tests/full/custom-domain-install.spec.ts. Search for any other notice that says "saved cards". Screenshots of the offline notice: phone 412 px and desktop 1280 px, light and dark, plus 360 px, one in Hebrew.
- [X] T022 [e2e:full] e2e/tests/full/saved.spec.ts: a fresh member of two decks favorites, likes and marks useful; opens Saved from the menu in at most three taps to a card; picks a filter, reloads, opens a card and goes back to the same filter; takes a mark back and sees the list follow; archives a card opened from a filter, lands on that filter without the card, and gets it back with Undo; deletes one and lands there too; moves through filters and rows by keyboard; no sideways scroll at 360 px; offline shows the last list and the needs-a-connection text. Models: reactions.spec.ts, mobile-fit.spec.ts. Depends on T014, T017, T020, T021.
- [X] T023 [P] [e2e:full] e2e/tests/full/custom-domain-handoff.spec.ts: a saved card of a deck on its own domain opens there from Saved on the main domain, and Saved on that domain lists only that deck's cards. Depends on T014.
- [X] T024 [P] Docs: a "Saved" section in docs/design/card-lifecycle.md, the menu entry and the `back` exception to D200 and D146 in docs/design/web-pwa.md, and one ground-rule line in CLAUDE.md.
- [X] T025 Measure SC-002 as in quickstart.md § Measure and record it in implementation-notes.md. If the first row takes over 1 s, or the API over 200 ms, stop and flag it with the query plan. Depends on T020.
- [X] T026 Run quickstart.md, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:int`, the `@full` specs touched here, and `pnpm build:web && pnpm budget`. Copy deviations to docs/design/card-lifecycle.md. Update PLAN.md Phase 14 and the Tracking section of community-go-list.md. Depends on all.

---

## Dependencies & Execution Order

- **Foundational** (T001 → T003 → T004 → T005 → T006) blocks every story. T002 needs only T001.
- **US1** needs Foundational. **US2** adds to the US1 page. **US3** needs Foundational only, except that its int tests share a file with US1 and US2.
- saved.int.test.ts is edited by T007, T008, T015, T018 in that order. SavedScreen.test.tsx by T011, T016.
- T021 and T024 can start at any time.

## Parallel Example: User Story 1

```text
T007 saved.int.test.ts | T009 search and back checks | T010 menu and host tests | T011 SavedScreen.test.tsx
then T012 search checks and back target | T013 page → T014 menu
```

## Implementation Strategy

1. Foundational, then US1: a usable page with All (MVP).
2. US2 filters, US3 proof and freshness.
3. Close-out: offline wording, e2e, docs, measurement. One PR.

## Phase 6: Convergence

- [X] T027 [e2e:full] In e2e/tests/full/saved.spec.ts exercise reload on a card opened from a filter then back, and reload of Saved while offline; in custom-domain-handoff.spec.ts open a row on the deck host and go back to Saved per FR-005, FR-016, quickstart scenarios 2 and 9 (partial)
- [X] T028 Fold the filter names in apps/web/src/saved/SavedScreen.tsx into the one label list in saved-search.ts per T012 (partial)
