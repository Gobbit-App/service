---

description: "Tasks for 066 Like and useful"
---

# Tasks: Like and useful

**Input**: Design documents from `specs/066-like-and-useful/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: re-check the next free migration number, D659–D667 and ADR-099 against main (plan § Settle before starting).

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: full, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US3 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]`
- **UI tasks** name their sibling and end with the screenshot requirement (constitution X)

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: table, contracts, reads and event type that every story uses.

- [X] T001 [P] Shared module packages/shared/src/reactions/index.ts, exported as `./reactions` in packages/shared/package.json: `REACTION_KINDS`, `reactionKindSchema`, `reactionStateSchema`, `reactionsSchema` and their types, as data-model.md § Shared constants and schemas. Add optional `reactions` to `itemSchema` in packages/shared/src/schemas/item.ts.
- [X] T002 [unit] packages/shared/src/reactions/index.test.ts: both kinds accepted and any other refused; a negative or fractional `count` refused; an extra key (such as a user id) refused; an item without `reactions` still parses. Depends on T001.
- [X] T003 Drizzle table `item_reactions` in packages/db/src/schema/item-reactions.ts, exported from packages/db/src/schema/index.ts. Columns, primary key and index exactly as data-model.md `item_reactions.item_id`, data-model.md `item_reactions.user_id`, data-model.md `item_reactions.kind` (enum built from `REACTION_KINDS`, as `card-reports.ts` does) and data-model.md `item_reactions.created_at`. Depends on T001.
- [X] T004 `pnpm db:generate` → packages/db/migrations/00NN_item_reactions.sql (next free number) plus hand-written packages/db/migrations/down/00NN_item_reactions.down.sql (drop table, then enum).
- [X] T005 [int] packages/db/test/item-reactions.int.test.ts: round-trip up/down/up; a duplicate (item, user, kind) refused; both kinds for one member accepted; an unknown kind refused; deleting the item, and deleting the user, each remove the rows (FR-002, FR-005, FR-013, FR-014).
- [X] T006 Add `item_reactions` with fate `export` and `erase` and its reason to apps/api/src/privacy/personal-data.ts (D667). The existing `personal-data.test.ts` passes (it fails from T003 until this is done). Depends on T003.
- [X] T007 Repository apps/api/src/repositories/reactions.repo.ts, following favorites.repo.ts:
  - `add(itemId, userId, kind)` and `remove(itemId, userId, kind)`, each returning whether a row changed (`ON CONFLICT DO NOTHING`);
  - `statesFor(userId, itemIds)`: one grouped query returning count and own flag per item and kind.
- [X] T008 [P] Decision event type `reaction.set` in apps/api/src/services/reactions.events.ts, following reports.events.ts: outcomes, reasons and fields exactly as plan § Accountability.

**Checkpoint**: table, contracts and repository exist.

---

## Phase 2: User Story 1 - A member reacts to a card (Priority: P1) 🎯 MVP

**Goal**: a member presses Like or Useful on an eligible card, sees it at once, and can take it back.

**Independent Test**: as a reader of a communal deck, press Useful, reload, see it pressed with 1; press again, reload, see it not pressed and no number.

### Tests for User Story 1

> Write these first and make sure they FAIL before implementation.

- [X] T009 [P] [US1] [int] apps/api/test/reactions.int.test.ts, reacting. Cover:
  - every role in a shared and a communal deck adds and removes both kinds independently (FR-001);
  - a repeated add and a repeated remove answer 200 and change nothing; two simultaneous adds by one member count once; two members at once count twice (FR-002, SC-002);
  - removing never touches another member's reaction (FR-003);
  - 404 with the same body as `GET /items/{id}` for: unknown card, non-member (also on a public deck), hidden category, personal deck, proposed, archived, deleted, unrevealed reminder (FR-004);
  - a session of a deck's own domain adds and removes a reaction on that deck's card (200), so the `deck` route class is proven;
  - the same 404 for a session of a deck's own domain on a card of another deck the person belongs to, and for a main-domain session on a card of a deck with an active domain; no row is written (FR-004; set up as scoped-session.int.test.ts does);
  - 400 for an unknown kind and for an `id` that is not a uuid, with no decision recorded; 401 signed out;
  - the card's `updatedAt`, list order, search order, item events, notifications and deck export are the same before and after (FR-012);
  - reactions survive edit, archive + restore, delete + undelete; the archived card has no `reactions` (FR-013).
- [X] T010 [P] [US1] [unit] apps/api/src/services/reactions.service.test.ts: accepted · added and removed; refused · not_found when the card can't be read and when it has no `reactions`; nothing recorded for a repeat; ids and kind only (FR-016). Other errors pass through unrecorded.
- [X] T011 [P] [US1] [unit] Extend apps/api/src/services/item-dtos.test.ts: `reactions` present with zeros on an eligible card; absent for each non-eligible case of data-model.md "Eligible card" and for an unknown deck; `statesFor` called once for a page and not at all when no card is eligible.
- [X] T012 [P] [US1] [unit] apps/web/src/api/reactions.test.ts: one kind is patched in item lists, the card query and search results; failure restores only that kind, keeping a change to the other kind made meanwhile; success stores the server's state; a card without `reactions` is left alone; the patch is there before the request settles; an add and a remove of the same card and kind from two mounted hooks are sent one after the other, and the last press wins (FR-011, SC-001).
- [X] T013 [P] [US1] [unit] apps/web/src/cards/CardReactions.test.tsx and additions to apps/web/src/ui/buttons/buttons.test.tsx. Cover:
  - nothing without `reactions`, on a card that is not published, and in the editor preview;
  - `aria-pressed`, the name with and without a total, no number at zero (FR-007, FR-010);
  - Hebrew words on a Hebrew deck;
  - offline: not acting, with the reason;
  - a second press while saving sends nothing and keeps focus.

  Await each button with `findByRole` (past bug `2026-12-16-racy-button-assertion`).

### Implementation for User Story 1

- [X] T014 [US1] Attach `reactions` in apps/api/src/services/item-dtos.ts for eligible cards only (D661), pass it through `toItemDto` in apps/api/src/lib/mappers.ts, and give the repository to both mapper constructions (apps/api/src/services/index.ts and apps/api/src/services/items.service.ts). The dependency is required, like `favorites`, not optional like `surveyStates`: a construction that forgets it must fail typecheck, not drop the field. Give the fakes in apps/api/src/services/item-dtos.test.ts and apps/api/src/services/items.service.test.ts the new dependency. Depends on T007.
- [X] T015 [US1] Service apps/api/src/services/reactions.service.ts: `set(user, itemId, kind, on)` reads the card with `items.service.get`, throws the same not-found when `reactions` is missing, writes, records the decision when a row changed, and returns that kind's fresh state from `statesFor`. Wire it in apps/api/src/services/index.ts. Depends on T008, T014.
- [X] T016 [US1] Routes apps/api/src/routes/reactions.ts per contracts/reactions-api.md (`id` parsed as a uuid, data-model.md `item_reactions.item_id`), registered in apps/api/src/app.ts and classified `deck` in apps/api/src/access/route-scope.ts. Run `pnpm api:openapi`. Depends on T015.
- [X] T017 [P] [US1] Add `thumb-up` and `lightbulb` to apps/web/src/ui/icons/icon-paths.ts and to `FILLABLE`; the existing icon-paths.test.ts passes.
- [X] T018 [P] [US1] Optional `pressed` and `count` props on apps/web/src/ui/buttons/Button.tsx (D665). Callers that pass neither render as before.
- [X] T019 [US1] `useSetReaction(itemId, kind)` in apps/web/src/api/reactions.ts per D666, including its mutation `scope`, with a `patchItemInPages` helper in apps/web/src/api/favorite-cache.ts. Cancel in-flight reads of the patched queries first, as `applyFavorite` does. Existing favorites code is not changed. Depends on T016.
- [X] T020 [US1] apps/web/src/cards/CardReactions.tsx, rendered in apps/web/src/cards/Card.tsx between the meta row and the action bar when not a preview; copy in apps/web/src/cards/card-copy.ts (D665); styles in apps/web/src/styles.css (tokens and logical properties only; labels added to the existing keep-label rule).
  - Sibling: `ui/FavoriteButton.tsx` (pressed state) and `.card__source` / `.card__clamp-toggle` (labelled button in a card).
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the sibling, for the deck list and Browse, plus one Hebrew phone shot and one at 360 px (SC-005).
  - Depends on T017, T018, T019.

**Checkpoint**: a member can react, and the reaction lasts.

---

## Phase 3: User Story 2 - Members see how a card was received (Priority: P2)

**Goal**: every member who can read the card sees both totals wherever the card is shown; nobody sees who, and visitors see nothing.

**Independent Test**: two members react; a third sees both totals, neither pressed, on all five surfaces; a visitor sees none.

- [X] T021 [P] [US2] [int] apps/api/test/reactions.int.test.ts, reading. Cover:
  - totals and own flag for two members in the card, list and search answers (FR-006);
  - an answer holds no id or name of a person who reacted, for a reader and for an owner (FR-008);
  - no `reactions` in `GET /public/{slug}/items`, one public item, or public search, and no total or button in the public HTML pages, their preview tags, or the private-card share page (FR-009, SC-003);
  - totals unchanged after a member leaves or is removed, and their own flags are back when they rejoin (FR-014).
- [X] T022 [P] [US2] [unit] Extend apps/api/src/services/public-dtos.test.ts: `toPublicItem` has no `reactions` key (FR-009).
- [X] T023 [US2] [e2e:full] e2e/tests/full/reactions.spec.ts. Cover:
  - A reacts to a card with both kinds; B sees both totals, not pressed, in the list, Browse, full view, search and card page (FR-006);
  - B reacts from a search result and it shows there at once; A takes one back and reloads;
  - offline: the button does not act and gives its reason, and totals still show;
  - a Hebrew deck shows the Hebrew words (not asserted: reader copy is pinned to English until D595, see implementation-notes.md § Deviations);
  - the public page of the card, signed out, has neither button nor total.
  - Depends on T020.

**Checkpoint**: totals are right everywhere and private where they should be.

---

## Phase 4: User Story 3 - A member's reactions are their own data (Priority: P3)

**Goal**: reactions are in the account export and go when the account is erased.

**Independent Test**: react to two cards, export, find both; erase the account and see the totals drop.

- [X] T024 [P] [US3] [int] Extend apps/api/test/account-export.int.test.ts: lists deck, title and kind, own cards included; leaves out cards the member can no longer read and deleted cards (FR-015).
- [X] T025 [P] [US3] [int] Extend apps/api/test/account-erasure.int.test.ts: totals unchanged while the account is closed, lower once it is erased (FR-014). Read the totals from another member's card answer. Depends on T014.
- [X] T026 [US3] `reactions` list in packages/shared/src/account-export.ts, its query in apps/api/src/repositories/account-export.repo.ts (modelled on `favoritesOnOthers`) and wiring in apps/api/src/services/export.service.ts, per data-model.md § Account export. Update the fakes in export.service.test.ts. Run `pnpm api:openapi`. Depends on T007, and on T016 because both regenerate packages/api-client.

---

## Phase 5: Close-out

- [X] T027 [P] Docs: a "Reactions" section with the alert thresholds of plan § Accountability in docs/design/card-lifecycle.md; the row and the two `Button` props in docs/design/icons-and-actions.md; `item_reactions` in docs/design/privacy.md where tables are listed; ADR-099 (D659–D661, D663) in docs/adr.md with one index row in docs/architecture.md (under 250 lines); one ground-rule line in CLAUDE.md.
- [X] T028 [P] SC-004: time a list of 20 cards with 200 reactions each before and after, on the local stack, and record both numbers in specs/066-like-and-useful/implementation-notes.md. Fail the task at 50 ms or more added.
- [X] T029 Run quickstart.md, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:int`, the new `@full` spec, and `pnpm build:web && pnpm budget`. Copy deviations to docs/design/card-lifecycle.md. Update PLAN.md Phase 14 and the Tracking section of community-go-list.md.

---

## Dependencies & Execution Order

- Phase 1 blocks everything. T001 → T002; T001 → T003 → T004 → T005, T006 and T007.
- US1: tests T009–T013 first. API T014 → T015 → T016; web T017 and T018 any time, T016 → T019, then T020.
- US2 needs US1. It adds no production code: US1 delivers the totals with the buttons, and US2 proves who can and cannot see them.
- US3 needs the API half of US1 (T014–T016) and can run beside its web half.
- T027 and T028 after the stories; T029 last.

### Parallel example

```text
After T008:  T009, T010, T011, T012, T013 (tests)   +   T024, T025 (US3 tests)
Then:        T014 → T015 → T016    beside    T017, T018
Then:        T019 → T020           beside    T026
```

## Implementation strategy

MVP is Phase 1 and US1. US2 and US3 ship in the same release: US2 holds the privacy tests, and US3 is required before the table holds real people's data.
