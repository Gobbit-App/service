---
description: "Task list for 057 invited people learn they are full users"
---

# Tasks: Invited people learn they are full users

**Input**: Design documents from `/specs/057-full-user-onboarding/`

**Prerequisites**: plan.md, spec.md, research.md (D534–D543), data-model.md, contracts/own-deck-note.md, quickstart.md

**Tests**: REQUIRED. Constitution principle V: every task that adds logic has a matching test task at the
right tier, and every row of the plan's traceability table maps to a test task.

**Organization**: Tasks are grouped by user story. All three are P1:

- US1 is the own-deck note itself (the MVP).
- US2 is the empty personal deck explaining itself. It does not depend on the note.
- US3 makes sure only the people who need the note see it.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2 or US3 (spec.md)
- **[Tier]**: test tasks only: `[unit]`, `[int]`, `[e2e:full]` (plan: E2E tier full)
- **UI tasks** name the sibling from the plan's "UI reference" line and end with the screenshot requirement (constitution X)

## Phase 0: Before starting

- [X] T000 Branch brought up to date with `origin/main` (merged, typecheck and unit tests passed). Owner reviewed the note copy in contracts/own-deck-note.md (en + he) and the empty personal deck copy; the final text is the contract's text. Both items in plan.md § Settle before starting are ticked

---

## Phase 1: Foundational (Blocking Prerequisites)

**Purpose**: the column and the shared DTOs that US1 and US3 need. US2 needs none of it.

- [X] T001 Add `ownDeckNoteDoneAt` to `users` in packages/db/src/schema/users.ts:
  - column `own_deck_note_done_at`, "`timestamptz(3)`", "Null: yes", "Default: null";
  - `timestamp({ withTimezone: true, precision: 3, mode: 'date' })`;
  - "Set once, when the person first takes either action on the own-deck note. It is never reset or backfilled" (data-model § users, D534);
  - "No new index: the column is read only by primary key".
- [X] T002 Run `pnpm db:generate` to produce packages/db/migrations/00NN_own_deck_note.sql, numbered with the next free number after `0034` and any 056 migrations already on main. Hand-write packages/db/migrations/down/00NN_own_deck_note.sql dropping the column. No backfill
- [X] T003 [int] In packages/db/test/migrations.int.test.ts: the migration round-trips (up → down → up), and existing users read `own_deck_note_done_at` as null (D534)
- [X] T004 [P] In packages/shared/src/schemas/deck.ts, add `ownDeckNote: z.object({ welcomeClosedAt: z.string().datetime() }).nullable()` to `deckDetailSchema`, plus an `OwnDeckNote` type. `deckSchema` and the public DTOs stay unchanged (data-model § Deck detail DTO).
- [X] T005 [P] Add `ownDeckNoteActionSchema = z.object({ action: z.enum(['opened', 'dismissed']) })` and its type. Put it in its own file, packages/shared/src/schemas/own-deck-note.ts, beside its sibling `analytics-consent.ts`, and export it the way that sibling is exported. The plan said "auth.ts (or me schema file)"; log this choice in implementation-notes.md
- [X] T006 [P] [unit] packages/shared/src/schemas/own-deck-note.test.ts and packages/shared/src/schemas/deck.test.ts:
  - `ownDeckNoteActionSchema` accepts `opened` and `dismissed` and rejects any other value or a missing `action`;
  - `deckDetailSchema` accepts `ownDeckNote: null` and `{ welcomeClosedAt: <ISO> }`, and rejects a non-datetime string.

**Checkpoint**: the column, the migration and the DTOs are in place

---

## Phase 2: User Story 1 - The inviting deck mentions your own deck, after day one (Priority: P1) 🎯 MVP

**Goal**: an invited person who is due sees a one-time, in-flow note on an invited deck from a day after they closed its welcome. "Open my deck" opens `/d/me`; "Got it" closes it. Either action ends it on every deck and device, offline included.

**Independent Test**: register through a deck invite and close the welcome. The same day shows no note. Moving the clock a day ahead shows the note above the Browse cards, in the deck's language. "Open my deck" lands on `/d/me`, and no deck or second browser shows the note again (quickstart steps 1–4 and 6).

### Tests for User Story 1

> Write these first and make sure they FAIL before implementation.

- [X] T007 [P] [US1] [int] apps/api/test/own-deck-note.int.test.ts, positive path:
  - **Shown for each door.** A person registered through each of `deck_invite`, `link_invite` and `waitlist_invite` (then accepting a deck invite) has an empty default deck and owns no deck. Once `DELETE /decks/{id}/welcome` has run, `GET /decks/{id}` answers `ownDeckNote: { welcomeClosedAt }`, equal to the membership's `welcome_dismissed_at`.
  - **Pre-053 membership.** A membership with `welcome_dismissed_at = accepted_at`, as the 0031 backfill left it, also gets the field.
  - **Welcome still open.** Before the welcome is closed, `ownDeckNote` is null.

  Covers FR-001, FR-002 and D535.
- [X] T008 [US1] [int] In apps/api/test/own-deck-note.int.test.ts, the PUT:
  - `PUT /me/own-deck-note` with `{ action: 'opened' }` answers 204 and sets `own_deck_note_done_at`. After it, `ownDeckNote` is null on that deck and on a second invited deck.
  - A second PUT (`dismissed`) answers 204 and keeps the first timestamp.
  - 400 for `{}` or `{ action: 'x' }`, as problem+json.
  - 401 without a session. An `ing_` ingest token is refused.
  - The decision event `me.own_deck_note` is logged with outcome `opened`, then `already_done`, and `dismissed` for a fresh user. Its fields are `requestId` and `userId` only.

  Covers FR-003, FR-006, D534, D541 and SC-005.
- [X] T009 [P] [US1] [unit] apps/web/src/deck-header/own-deck-note-gate.test.ts for the pure decision, which takes these inputs:
  - `ownDeckNote`, today, `consentPending`, `hasWelcome`, `welcomeDismissalPending`, `donePendingForUser`, `startsInBrowse` and `hintDue`.

  Cases:
  - Hidden on the same local day as `welcomeClosedAt`; shown on an earlier day.
  - A `welcomeClosedAt` of 23:30 UTC that is already the next day in a positive-offset zone compares by the local day (D536).
  - Hidden while any of these holds: the consent wall is pending, there is a welcome, a welcome dismissal is pending, or a done is pending for this user.
  - `hintDue` hides it only when the visit starts in Browse (D537).
- [X] T010 [P] [US1] [unit] apps/web/src/deck-header/own-deck-note-store.test.ts:
  - It writes and reads `{ userId, action }` under `gobbit:own-deck-note-done:v1` via `defaultStore()`.
  - An entry for another user reads as "not pending for this user".
  - A corrupt value reads as empty.
  - `clear()` removes it (data-model § Device-local store, D538).
- [X] T011 [P] [US1] [unit] apps/web/src/deck-header/OwnDeckNote.test.tsx:
  - **Copy and direction.** It renders `OWN_DECK_NOTE_COPY[deck.language]`. A Hebrew deck gives `lang="he" dir="rtl"` on the region (FR-005, FR-007).
  - **Accessibility.** It is a labelled region. "Open my deck" and "Got it" are found by role and name and are reachable by Tab. On close, focus goes to the deck content's first focusable element, never to `body` (FR-012).
  - **Either action:**
    - sets `ownDeckNote: null` in every cached `deckQuery`;
    - writes the pending entry;
    - sends the PUT with the matching `action`.
  - **"Open my deck"** navigates to `/d/me` even when the PUT fails (FR-006).
  - **Pending entry:**
    - 204 or 400 drops it.
    - 401 or a network error keeps it.
    - On the `online` event it is re-sent.
    - An entry belonging to another user is never sent (FR-013, D538).
- [X] T012 [P] [US1] [unit] apps/web/src/deck-header/use-own-deck-note.test.ts covers the per-visit latch hook used by `DeckLayout`:
  - A cached `ownDeckNote: null` followed by a fresh due answer (`isFetchedAfterMount`) shows the note.
  - Offline, the cached answer decides.
  - Once the visit has started without the note, a later refetch to non-null does not show it.
  - A refetch to null hides a shown note.
  - Moving to another slug decides again.
  - Moving from a list into Browse while the hint is due hides it for the rest of the visit (D537, FR-014, SC-005).
- [X] T013 [US1] [e2e:full] e2e/tests/full/own-deck-note.spec.ts (`@full`), using role-based locators only:
  - **Same day.** An owner makes a link invite. A fresh person registers through the mailbox and lands in Browse, then answers consent, closes the welcome and the hint. Reloading the deck shows no note.
  - **Next day.** `page.clock` installs one day ahead before the next navigation. The deck shows the note above the stage, and the first card stays visible.
  - **Open my deck.** "Open my deck" lands on `/d/me`. Reopening the invited deck shows no note.
  - **Second device.** A new browser context for the same person shows no note.
  - **Got it.** A second person closes the note with "Got it", and it does not come back.

  Covers FR-001–FR-003, FR-006, SC-001, SC-003, SC-005, D536 and D540.

### Implementation for User Story 1

- [X] T014 [US1] In apps/api/src/repositories/users.repo.ts:
  - Add `ownDeckNoteDue(userId)`. It is one query returning true only when all of these hold:
    - "`users.registered_via IN ('deck_invite','link_invite','waitlist_invite')`. Null does not count."
    - "`users.own_deck_note_done_at IS NULL`"
    - "`NOT EXISTS` an item with `deleted_at IS NULL` (any status) in the account's deck where `is_default`"
    - "`NOT EXISTS` a live deck on the person's account with `kind <> 'personal'`"

    Follow the existing user → account join that `decks.service` uses for `isDefault`, with no new relationship (D539).
  - Add `markOwnDeckNoteDone(userId)`: "`UPDATE users SET own_deck_note_done_at = now() WHERE id = $1 AND own_deck_note_done_at IS NULL RETURNING id`". It returns whether a row changed.
- [X] T015 [US1] Add the outcomes `opened`, `dismissed` and `already_done` for `me.own_deck_note` (level info, fields `requestId` and `userId`) in apps/api/src/services/own-deck-note.events.ts, following `analytics-consent.events.ts` (D541). In `users.service.ts`, add `closeOwnDeckNote(actor, action)`, which calls `markOwnDeckNoteDone` and records the outcome: the action when a row changed, otherwise `already_done`. Add a unit test, apps/api/src/services/users.service.test.ts (or the existing service test file), for the outcome mapping.
- [X] T016 [US1] In apps/api/src/services/decks.service.ts, `get` returns `ownDeckNote`. The field is non-null only when all of these hold:
  - the caller is not on the deck's owning account;
  - the deck is not personal;
  - the caller's active membership has `acceptedAt` and `welcomeDismissedAt` set;
  - `ownDeckNoteDue(userId)` is true.

  Call `ownDeckNoteDue` only after the deck-level checks pass. `welcomeClosedAt` is `welcomeDismissedAt.toISOString()`. The public service stays untouched (D535).
- [X] T017 [US1] In apps/api/src/routes/me.ts, add `PUT /me/own-deck-note`:
  - It requires session auth, and its body is `ownDeckNoteActionSchema`.
  - It answers 204, 400 or 401 per contracts/own-deck-note.md, copying the `PUT /me/analytics-consent` route.
  - It only parses and calls `closeOwnDeckNote`.

  `GET /decks/{id}` picks up the new field through `deckDetailSchema`.
- [X] T018 [US1] Run `pnpm api:openapi` to regenerate packages/api-client.
- [X] T019 [P] [US1] Add apps/web/src/deck-header/own-deck-note-copy.ts: `OWN_DECK_NOTE_COPY: Record<Language, { message, open, close, label }>`, with whole sentences, in the shape of `welcome-copy.ts`. Take the text from the T000-approved copy, falling back to the draft in contracts/own-deck-note.md. It never names the personal deck (D542).
- [X] T020 [P] [US1] apps/web/src/deck-header/own-deck-note-store.ts: the pending `{ userId, action }` in `gobbit:own-deck-note-done:v1` via `defaultStore()`, following `welcome-store.ts`. Sign-out leaves it in place (data-model § Device-local store).
- [X] T021 [P] [US1] apps/web/src/deck-header/own-deck-note-gate.ts: the pure decision tested in T009. It compares local calendar days, with no date library unless the project already has one in the web bundle.
- [X] T022 [US1] Add apps/web/src/api/own-deck-note.ts, beside `deck-welcome.ts`. It sends `api.PUT('/me/own-deck-note', { body: { action } })`. A helper that applies `ownDeckNote: null` to every cached deck detail (`queryClient.setQueriesData` over the deck query key) also goes here.
- [X] T023 [US1] Add apps/web/src/deck-header/use-own-deck-note.ts, the latch hook tested in T012. It takes the deck query result (`data`, `isFetchedAfterMount`), the slug, `useOnline()`, consent pending (`DeckHeader`'s `consentPending` rule, reused and not copied), the welcome and its pending store, the own-deck-note store for `me.id`, and whether the visit starts in Browse with `shouldShowHint()` due.
  - It re-sends a pending done on mount and on `online`.
  - Log in implementation-notes.md that this hook file is an addition to the plan's source tree, which put the latch inline in `DeckLayout`.
- [X] T024 [US1] Add apps/web/src/deck-header/OwnDeckNote.tsx plus `.own-deck-note` rules in apps/web/src/deck-header/deck-header.css:
  - **Strip.** A full-width, in-flow strip that pads for `--safe-top` like `.offline-banner`.
  - **Content, as in `UpdatePrompt`:**
    - a text span;
    - a primary `ui/buttons` `Button`, "Open my deck";
    - an `IconButton` close from `ui/icons`, named "Got it".
  - **Language and markup.** `lang`/`dir` come from the deck. It is a labelled region. Use tokens only and logical properties.
  - **Siblings:** `UpdatePrompt` (content) and `.offline-banner` (placement).

  Screenshots: phone 412 px + desktop 1280 px, light + dark, English and Hebrew, on a card list, compared with `UpdatePrompt` / `.offline-banner`.
- [X] T025 [US1] In apps/web/src/routes/d.$slug.tsx (`DeckLayout`):
  - Use `use-own-deck-note` to build the note element.
  - On card-list screens, render it between `DeckHeader` and `<main>`.
  - For the Browse route, which renders as a bare `<Outlet/>`, provide the element through a small React context next to the layout.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, of a card list with the note, compared with `.offline-banner`.
- [X] T026 [US1] In apps/web/src/browse/BrowseScreen.tsx (or the Browse route), plus apps/web/src/browse/browse.css:
  - Read the note from the context and render it above the stage.
  - Add `.browse--note`, which makes `.browse` a column and sets `--browse-top: 60px` on `.browse--note` itself. The stage takes the rest of the height (D540).
  - Check that keep-place survives closing the note, and check RTL.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, English and Hebrew, of Browse with the note and after closing it, compared with `.offline-banner`.

**Checkpoint**: US1 works on its own. T007–T013 pass.

---

## Phase 3: User Story 2 - The personal deck explains itself (Priority: P1)

**Goal**: an empty personal deck (`/d/me`, All view) says it is the person's own and only they see it, and offers "Add a card" and "Start a deck to share", in both the card list and Browse.

**Independent Test**: open an empty `/d/me`. It shows "Your own deck". "Add a card" opens `/d/me/new`. "Start a deck to share" opens the new-deck form in place, and cancel restores the actions. After adding a card, the list shows as today. Empty Favorites, and other empty decks, keep today's copy (quickstart steps 4–5).

### Tests for User Story 2

- [X] T027 [P] [US2] [unit] apps/web/src/items/PersonalDeckEmpty.test.tsx:
  - **Copy.** Title "Your own deck" and body "Only you see the cards you keep here. Save notes, links and lists for yourself, or start a deck to share with others.".
  - **"Add a card"** is a link to `/d/me/new`.
  - **"Start a deck to share"** swaps the actions for `NewDeckForm`. Cancel brings the actions back.
  - **Accessibility.** Actions are found by role and name (FR-008, FR-012).
- [X] T028 [P] [US2] [unit] In apps/web/src/items/ItemList.test.tsx:
  - The default deck on the All filter with no cards renders `PersonalDeckEmpty`.
  - The Favorites filter on the default deck, and an empty shared deck, still render `emptyListCopy`.
  - Offline with nothing loaded shows the existing offline state (FR-009, FR-010, D543).

### Implementation for User Story 2

- [X] T029 [US2] Add apps/web/src/items/PersonalDeckEmpty.tsx: `EmptyState` with the copy above in English only (FR-010, beside `empty-copy.ts`), and its `action` slot holding:
  - a `ButtonLink` to `/d/me/new`;
  - a `Button` that shows `NewDeckForm` in place, with `onClose` restoring the actions. On success the form goes to the new deck's settings, as it already does.

  Siblings: `EmptyState` and the deck list's `NewDeckForm`. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the deck list's new-deck form.
- [X] T030 [US2] Use `PersonalDeckEmpty` in apps/web/src/items/ItemList.tsx and apps/web/src/browse/BrowseCards.tsx when the deck is the default deck (slug `me` / `isDefault`), the filter is All, and there are no cards. Every other case keeps `emptyListCopy`. Screenshots: phone 412 px + desktop 1280 px, light + dark, of the empty `/d/me` in the card list and in Browse, compared with `EmptyState` as today.
- [X] T031 [US2] [e2e:full] In e2e/tests/full/own-deck-note.spec.ts:
  - After "Open my deck", `/d/me` shows "Your own deck".
  - "Add a card" opens the editor on `/d/me/new`.
  - Back on `/d/me`, "Start a deck to share" opens the form in place, and creating a deck lands on its settings.
  - Once a card exists, `/d/me` shows the card and no "Your own deck".

  Covers FR-008, FR-009, FR-011 and SC-002.

**Checkpoint**: US2 works on its own, with or without US1.

---

## Phase 4: User Story 3 - Only people who need it see it (Priority: P1)

**Goal**: open sign-in registrations, accounts with no recorded door, people with a card in their own deck, deck owners and the deck's owning account never see the note, and the personal deck never shows it.

**Independent Test**: for each excluded person, open their invited deck after the welcome is closed. The API answers `ownDeckNote: null`, and the app shows no note (quickstart § Negative checks).

### Tests for User Story 3

- [X] T032 [P] [US3] [int] In apps/api/test/own-deck-note.int.test.ts, exclusions. `ownDeckNote` is null for each of these:
  - **Door:**
    - `registered_via = 'open_sign_in'`;
    - `registered_via` null.
  - **Own deck in use:**
    - an invited person with a published card in their default deck;
    - the same with only a proposed card;
    - the same with only an archived card.
  - **Owns a deck.** An invited person whose account owns a live `shared` deck.
  - **Owning account.** The deck owner, and a co-owner on the deck's owning account.
  - **Personal deck.** `GET` of the person's own personal deck.
  - **Left the deck.** A removed membership.

  And it is non-null again for an invited person whose only default-deck card is soft-deleted (`deleted_at` set).

  Covers FR-001, FR-002, SC-004 and Story 3 scenarios 1, 2 and 4.
- [X] T033 [US3] [int] In apps/api/test/own-deck-note.int.test.ts:
  - A waitlist-invite registration (personal deck only) that later accepts a deck invite gets the note once that welcome is closed (Story 3 scenario 3).
  - With two invited decks, both answer the field until done, and neither does after (scenario 5).
- [X] T034 [US3] [e2e:full] In e2e/tests/full/own-deck-note.spec.ts:
  - A person who creates a shared deck before the clock moves sees no note on the invited deck a day later.
  - The deck owner sees no note on their deck a day later.

  Covers SC-004.

### Implementation for User Story 3

- [X] T035 [US3] Make T032–T034 pass against T014 (apps/api/src/repositories/users.repo.ts) and T016 (apps/api/src/services/decks.service.ts). Fix the eligibility query or the service gate only where a case fails, with no new rules. Log in implementation-notes.md any case the plan did not foresee.

**Checkpoint**: US1, US2 and US3 all work. The existing invite, welcome and member suites stay green.

---

## Phase 5: Close-out

**Purpose**: keep the repository's docs and gates true

- [X] T036 Run `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int` and `pnpm budget`; the note sits in the deck layout chunk. Also run `pnpm test:unit` on `ui-system.test.ts`, whose baselines must not rise.
- [X] T037 Run the e2e tier from the plan. Run `pnpm test:e2e --grep "own-deck-note|welcome|invite"` locally. The `@smoke` invite journey and 053's `@full` `welcome.spec.ts` must pass unchanged (FR-014).
- [X] T038 [P] Add an "Own-deck note (057)" section to docs/design/profile.md, after § Welcome (D534–D543). Add the `me.own_deck_note` alert threshold to "Runbook thresholds": look into it if `already_done` > 3× `opened` + `dismissed` over a day. Copy the "Deviations from the plan" list from implementation-notes.md.
- [X] T039 [P] docs/architecture.md: at most one line in the profile/onboarding summary. There is no new ADR (research.md: none becomes an ADR). Keep the file under 250 lines.
- [X] T040 [P] CLAUDE.md "Roles" ground rule: add one short clause on the own-deck note (`users.own_deck_note_done_at`, `PUT /me/own-deck-note`, after the welcome, from a later day).
- [X] T041 Update PLAN.md Phase 16 item 4: mark the 057 slice built. In community-go-list.md, tick H8 on merge and add a progress-log line with the deviations.
- [X] T042 Run the quickstart.md validation: automated commands, manual steps 1–6 and the negative checks.
- [ ] T043 Run `/speckit-converge` until it reports Converged, then `/ponytail:ponytail-review` before the PR.

---

## Dependencies & Execution Order

- **Phase 0** comes before everything. T019 waits for the copy review in T000.
- **Foundational (T001–T006)** blocks US1 and US3:
  - T002 needs T001, and T003 needs T002.
  - T004, T005 and T006 can run alongside T001–T003.
- **US1, API**: T014 → T015 → T016 → T017 → T018.
- **US1, web**:
  - T019, T020 and T021 can start after Phase 1.
  - T022 needs T018.
  - T023 needs T020, T021 and T022.
  - Then T024 → T025 → T026.
- **US2** needs no Foundational task and can run alongside US1. T029 → T030 → T031. T031 extends the spec file from T013, so it runs after T013.
- **US3**:
  - T032 and T033 need T016.
  - T034 extends T013.
  - T035 comes last in the phase.
- **Close-out** comes after all three stories.

### Within each story

- Tests come first, and they fail before implementation.
- The order is schema → repository → service → route → `api:openapi` → web.

## Parallel Opportunities

- **Phase 1**: T004, T005 and T006 alongside T001–T003.
- **US1 tests**:
  - T007 and T008 share `own-deck-note.int.test.ts`, so run them one after the other.
  - T009, T010, T011 and T012 are in different files and can run in parallel.
- **US1 implementation**: T019, T020 and T021 alongside the API chain T014–T018.
- **US2**: the whole story (T027–T030) alongside US1; it touches `items/` and `BrowseCards.tsx` only. Exception: T030 and T026 both touch Browse, in different files, so check that `BrowseCards.tsx` and `BrowseScreen.tsx` do not conflict.
- **US3**: T032 and T033 share a file with T007 and T008, so run them one after the other.
- **Close-out**: T038, T039 and T040 in parallel.

## Implementation Strategy

- **MVP = Phase 1 + US1 + US3.** US1 cannot ship without US3's exclusions: the note would reach deck owners (SC-004). US3 is mostly tests over the US1 query.
- **US2** is a separate increment. On its own it improves every empty personal deck.
- Aim for one feature PR (#205). If it grows past a comfortable review, split it as PR 1 = US2 and PR 2 = US1 + US3, following the "small PRs per stream" convention.

## Notes

- [P] tasks touch different files and have no dependencies.
- Log decisions the plan did not make, and deviations from it, in specs/057-full-user-onboarding/implementation-notes.md as you go. Already expected: the schema file name (T005) and the latch hook file (T023).
- Commit after each task or logical group, using conventional commits, e.g. `feat(api): own-deck note`.
- Spec traceability:
  - FR-001: T007, T014, T032
  - FR-002: T007, T009, T012, T013, T032
  - FR-003: T008, T013
  - FR-004: T024–T026 (screenshots)
  - FR-005: T011, T019
  - FR-006: T008, T011, T013
  - FR-007: T011, T019
  - FR-008: T027, T031
  - FR-009: T028, T031
  - FR-010: T027, T028
  - FR-011: T031 ("Open my deck" → `/d/me` in the main app; Track J keeps it there, nothing to build now)
  - FR-012: T011, T027
  - FR-013: T010, T011
  - FR-014: T012, T037
  - SC-001 and SC-003: T013
  - SC-002: T031
  - SC-004: T032, T034
  - SC-005: T008, T012, T013, T033
  - SC-006: manual cohort walkthrough (go-list stage 4), not automated
  - D541 (Accountability): T008, T015

---

## Phase 6: Convergence

- [X] T044 [unit] Add a DeckLayout component test (apps/web/src/routes/d.$slug.test.tsx or beside it) per plan traceability FR-002 / D537 (partial): a cached `ownDeckNote: null` followed by a fresh due answer shows the note; the latch waits until `me` and `config` have loaded before deciding (the cold-load bug found in T025); a later refetch to non-null does not show it; a refetch to null hides it; moving to another slug decides again
- [X] T045 Remove `useOwnDeckNoteRetry` from apps/web/src/deck-header/OwnDeckNote.tsx, or justify it, per plan Pruned / constitution IX (unrequested): nothing mounts it and `useOwnDeckNote` already re-sends a pending entry on mount and on `online`. Move the pending-entry cases in OwnDeckNote.test.tsx to the hook's test if they only exercise the removed hook
- [X] T046 Check keep-place after closing the note in Browse (scroll to the second card, tap "Got it", the same card stays) and add a BrowseScreen.test.tsx case if it can be asserted in jsdom, per T026 / FR-004 (partial)
