---
description: "Tasks for 063-communal-suggestions"
---

# Tasks: Suggesting on communal decks

**Input**: Design documents from `/specs/063-communal-suggestions/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below. Write each story's tests first and see them fail.

**Organization**: by user story. The four stories are ordered **US4 → US1 → US2 → US3**. US4 (the owner switch) is P1 and the spec says nothing else may ship without it. US1 and US2 are P1 and ship together. US3 is P2. The journey e2e spans all four, so it gets its own phase.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 (spec.md)
- **[Tier]**: `[unit]`, `[int]`, `[e2e:full]` (E2E tier: full, D630)
- **UI tasks** name their sibling (plan "UI reference") and end with the screenshot clause (constitution X). Suggester screens run in the reader frame. `useReaderLanguage()` stays pinned to `en` until 061 T053, so take the Hebrew screenshots from the running app with a local override of `useReaderLanguage` returning `'he'`, and never commit the override (D629).

## Copy rules (every copy task)

- One `<surface>-copy.ts` per surface: `export const X_COPY: Record<Language, XCopy>`, with `XCopy` taken from the English object, as in 054/061 (D629). Components read `X_COPY[useFrameLanguage()]` from `apps/web/src/i18n/reader-frame.ts`.
- Sentences are whole entries. Deck and member names render inside `<bdi>`.
- Each copy module gets a `<surface>-copy.test.ts` [unit]: every Hebrew string is non-empty and contains a Hebrew letter.
- `apps/web/src/reader-copy.test.ts` baselines must not rise. The new reader-frame files carry no literal English outside `*-copy.ts`.
- Each new Hebrew string goes in the curator table in `specs/063-communal-suggestions/implementation-notes.md` (file, key, English, Hebrew).
- Gendered forms follow `docs/design/i18n.md`.

## PR slicing (small PRs per stream)

| PR | Tasks | Ships |
|----|-------|-------|
| 1. Shares fix | T040, T046 | D623 for every sharer, no flag needed: "Your shares" never shows an unreadable card |
| 2. API | T001–T011, T013, T016–T018, T023–T026, T034–T035, T037–T038, T041–T042, T047–T048 | Schema, flag, gate, review flag and events, pending section, `api:openapi`. Deploys inert: every flag is off |
| 3. Web + journey | T012, T014–T015, T019–T022, T027–T033, T036, T039, T043–T045, T049–T060 | Switch, suggest and list routes, picker, review label, Notifications, e2e, docs |

PR 1 can land first. PR 3 depends on PR 2's regenerated client.

---

## Phase 1: Foundational (blocks every story)

**Purpose**: schema, shared DTOs and helpers, the env var and problem types.

- [ ] T001 Drizzle schema. In `packages/db/src/schema/decks.ts`, next to `surveysPublic`, add `suggestionsOpen` = `suggestions_open boolean NOT NULL DEFAULT false` with check `decks_suggestions_open_chk`: `NOT suggestions_open OR kind = 'communal'`. In `packages/db/src/schema/ingest-jobs.ts`, add `suggestion` = `suggestion boolean NOT NULL DEFAULT false`. No new index: `ingest_jobs_sharer_deck_idx` already covers the cap count (data-model.md).
- [ ] T002 `pnpm db:generate` → `packages/db/migrations/0042_deck_suggestions.sql` (062 took 0041). Use the next free number if anything else took 0042, and log the number in implementation-notes.md. The SQL must match data-model.md § Migration. Hand-write `packages/db/migrations/down/0042_deck_suggestions.down.sql`, which drops the constraint and both columns.
- [ ] T003 [P] [int] `packages/db/test/deck-suggestions.int.test.ts`. Cover:
  - existing decks and jobs read `false` after migrate;
  - setting `suggestions_open = true` on a `shared` or `personal` deck fails on `decks_suggestions_open_chk`, and on a `communal` deck it succeeds;
  - the down file reverses the migration cleanly (FR-001, constitution III).
- [ ] T004 [P] DTOs in `packages/shared/src/schemas/deck.ts`: add `deckSchema.suggestionsOpen: z.boolean()` and `deckPatchSchema.suggestionsOpen: z.boolean().optional()` (strict schema). Map the column in `toDeckDto` in `apps/api/src/lib/mappers.ts`. Update the `deck.ts` schema tests and every deck fixture or factory the new required field breaks.
- [ ] T005 [P] Constants in `packages/shared/src/ingest/constants.ts`: `SUGGESTION_DAILY_CAP = 5` and `SUGGESTION_NOTICE_DAYS = 14`, both exported through `@gobbit/shared/ingest` (contracts/api.md § Shared helpers).
- [ ] T006 [P] [unit] `packages/shared/src/authz/can-suggest.test.ts`, written first. `canSuggest(role, deck)` returns true only for `reader` on `{ kind: 'communal', suggestionsOpen: true }`. It returns false for:
  - a reader when `suggestionsOpen` is false;
  - a reader on a `shared` or `personal` deck;
  - `editor`, `maintainer` and `owner`, who have `item.create` and keep their own paths;
  - role `null` (D618).
- [ ] T007 Implement `canSuggest(role: MemberRole | null, deck: { kind: DeckKind; suggestionsOpen: boolean }): boolean` in `packages/shared/src/authz/can-suggest.ts`: a member without `can(role, 'item.create')` on a communal deck with the flag on. Export it from `packages/shared/src/authz/index.ts` so T006 passes.
- [ ] T008 Env var `SUGGESTION_DAILY_CAP` (approved 2026-12-15).
  - Add it to `apps/api/src/env.ts` as `positiveInt(SUGGESTION_DAILY_CAP)`, optional, defaulting to the shared constant, like `INGEST_DAILY_CAP`. Pass it to the ingest service in `apps/api/src/services/ingest-wiring.ts`.
  - `apps/api/src/env.test.ts`: default 5; override accepted; 0 or a non-number refused.
  - Add an `infra/docker-compose.yml` `x-api-env` line, the README env table row, and a `CHANGELOG.md` entry: optional, not a deploy blocker, links the approval.
- [ ] T009 [P] Problem helpers in `apps/api/src/errors/http-errors.ts`:
  - `suggestionsClosed()` → 403, type `/problems/suggestions-closed`, detail "This deck isn't taking suggestions right now.";
  - `suggestionLimit(retryAfterSeconds)` → 429, type `/problems/suggestion-limit`, with a `Retry-After` header like `rateLimited()`.
  - Add both types to the OpenAPI problem list wherever the existing problem types are registered.
- [ ] T010 [P] Create `specs/063-communal-suggestions/implementation-notes.md` with three headings: "Decisions", "Deviations" and the Hebrew curator table (file, key, English, Hebrew).

**Checkpoint**: decks and jobs carry the new columns, `canSuggest` exists, and the cap and problem types are ready. Nothing behaves differently yet.

---

## Phase 2: User Story 4 — The owner switches suggesting on and off (Priority: P1)

**Goal**: owners of a communal deck switch "Members can suggest cards" on and off. Nobody else can, and it doesn't exist on other decks.

**Independent test**: as an owner, toggle the setting on a communal deck. As a maintainer, get refused. On a shared or personal deck there is no switch, and the PATCH is refused.

### Tests for User Story 4

- [ ] T011 [P] [US4] [int] `apps/api/test/decks.int.test.ts`, per contracts/api.md § Deck DTO. Cover:
  - a new communal deck has `suggestionsOpen: false`, and every member's deck DTO carries the field (FR-001);
  - account owner and co-owner on a communal deck → 200, and `deck.suggestions` changed `{ from, enabled }` (FR-002);
  - maintainer → 403 `/problems/owner-required`, and `deck.suggestions` refused · `not_owner`;
  - owner on a shared deck, and on a personal deck → 422 `/problems/suggestions-communal-only`, and refused · `not_communal`;
  - editor and reader → 403 `forbidden('deck.update')` with no `deck.suggestions` event;
  - non-member → 404.
- [ ] T012 [P] [US4] [unit] `apps/web/src/deck-admin/SuggestionsSwitch.test.tsx`, copied from `SurveysPublicSwitch.test.tsx`. Cover:
  - it renders only on communal decks;
  - checkbox `role="switch"` named "Members can suggest cards", with the hint text;
  - disabled for non-owners, offline, and while an update is pending;
  - toggling calls the deck update with `{ suggestionsOpen }`.

### Implementation for User Story 4

- [ ] T013 [US4] Copy the `surveysPublic` pattern (`apps/api/src/services/decks.service.ts` around lines 204–242) for the flag rule in `decks.service.update`:
  - `suggestionsOpen` in the patch from a caller who is not an owner → `ownerRequired(...)`;
  - a non-communal deck → `unprocessable(..., '/problems/suggestions-communal-only')`;
  - after commit, a changed value records `deck.suggestions` changed `{ from, enabled }`;
  - each refusal records refused with reason `not_owner` | `not_communal`.
  - Add the event and its levels to `apps/api/src/services/decks.events.ts`. T011 passes. The client is regenerated once in T026.
- [ ] T014 [US4] Create `apps/web/src/deck-admin/SuggestionsSwitch.tsx`, a copy of `SurveysPublicSwitch.tsx` (`.admin-public` > `label.admin-public__switch`, `role="switch"`, saves at once through `useUpdateDeck`). The `p.muted` hint reads "Readers can send cards for review. Nothing is published until an owner or maintainer accepts it." Render it in `apps/web/src/deck-admin/DeckSection.tsx` beside the surveys switch, on communal decks only. English only, since deck settings stay English (D628). T012 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `SurveysPublicSwitch`.
- [ ] T015 [US4] Run `pnpm test:unit --filter web` and make `apps/web/src/ui-system.test.ts` pass with no raised baseline.

**Checkpoint**: an owner can open suggesting on a communal deck. Nothing reads the flag yet.

---

## Phase 3: User Story 1 — A reader suggests a card (Priority: P1) 🎯 MVP

**Goal**: a reader of a communal deck with suggesting on sends a link, text or a shared page from the deck, the paste box or the Android share target. It arrives as a proposal, and every refusal is recorded.

**Independent test**: with the flag on, a reader suggests through `/d/$slug/suggest` and through `/share`. Both arrive in review, neither is visible to other members, and the reader's card lists are unchanged. With the flag off, or on a shared deck, there is no entry and sending is refused.

### Tests for User Story 1

- [ ] T016 [P] [US1] [int] New file `apps/api/test/suggestions.int.test.ts`: the gate, with one assertion per `ingest.suggestion` outcome and reason (D619, contracts/api.md § POST /ingest).
  - **Accepted**: a reader with a session, channel `pwa` and `paste`, on a communal deck with the flag on → 202. The job has `suggestion = true`, and `ingest.suggestion` accepted carries `jobId`, `deckId`, `userId` and `requestId`, with no text or URL (FR-004). A suggestion carrying a PDF file → 202 with `suggestion = true`, proposed as a media card like any share (D395).
  - **`token_or_email`**: the reader's unbound `ing_` token with the communal `deckId` in the body → 403 `forbidden('item.create', 'reader')`. Email-in from the reader's address, through the inbound webhook fixture the existing email-in tests use, is refused the same way. The reader's `POST /me/ingest-tokens` bound to the communal deck → 403, and no token is created (FR-004).
  - **`not_communal`**: a reader of a shared deck → 403 as today (FR-007).
  - **`suggestions_closed`**: the flag is off → 403 `/problems/suggestions-closed`.
  - **`daily_limit`**: the 6th suggestion to the same deck within 24 h → 429 `/problems/suggestion-limit` with `Retry-After` equal to the oldest counted suggestion + 24 h − now. A second communal deck still accepts. `SUGGESTION_DAILY_CAP` overrides the default (FR-009).
  - **`user_cap`**: a reader past the existing per-person cap → 429 as today.
  - **Unchanged**: an editor on the same communal deck has no `ingest.suggestion` event and `suggestion = false`, and the job publishes as today (FR-017). A non-member → 404 with no event. A main-domain session suggesting to a deck with an active custom domain → 404 `deck_on_domain` with no event (062 D599).
  - **Off keeps waiting** (FR-003): switching the flag off leaves earlier suggestions in `GET /decks/{id}/review` and in the reader's shares.
  - **Proposal only** (FR-005): on a deck with auto-publish, the reader's job is held `held_not_publisher`. The reader's `POST /items/{id}/publish`, PATCH, archive and delete on their own suggestion → 403.
  - **Not visible** (FR-014): before publish, another reader's deck list, search and Ask exclude the suggestion. `/public/{slug}`, public search and `/p/{slug}` exclude it.
- [ ] T017 [P] [US1] [int] `apps/api/test/ingest-spend-guard.int.test.ts`: a reader's suggestion without `smart_share` makes no model call and records `ingest.extraction_skipped` · `smart_share_off`. With `smart_share`, extraction runs as for any sharer (FR-008, D622).
- [ ] T018 [P] [US1] [int] Extraction scope for a suggester (FR-010, D622, edge cases):
  - `apps/api/test/ingest-pipeline.int.test.ts`: extraction for a reader's suggestion is offered only categories the reader can read, and never files into a maintainers-only category. A proposed new category stays a suggestion, created only on publish.
  - `apps/api/test/ingest-surveys.int.test.ts`: a reader's shared poll becomes an ordinary proposal, never a survey card.
- [ ] T019 [P] [US1] [unit] `apps/web/src/share/suggest-copy.test.ts` (copy rules).
- [ ] T020 [P] [US1] [unit] `apps/web/src/app/create-actions.test.ts`. Cover:
  - a suggester (`canSuggest` true) gets exactly "Suggest a card" → `/d/$slug/suggest` and "Your suggestions" → `/d/$slug/suggestions`, labelled from the suggest copy in the frame language;
  - a reader on a deck with the flag off, and a reader of a shared deck, get no entries (FR-007);
  - editor, maintainer and owner entries are unchanged;
  - offline behaves like "Paste or share" today.
- [ ] T021 [P] [US1] [unit] `apps/web/src/share/share-deck.test.ts`. Cover:
  - `shareableDecks` lists suggest decks after the decks the person can add to, each marked as a suggest deck and labelled "Suggest to {deck}";
  - a reader with no suggest deck and no add deck still gets the "Nowhere to share to" case;
  - a flag-off communal deck and a shared deck are not listed for a reader (FR-007, US1 #4).
- [ ] T022 [P] [US1] [unit] New file `apps/web/src/share/SuggestScreen.test.tsx`. Cover:
  - the intro names the deck inside `<bdi>` and says the curators review it, it isn't published until accepted, and members see the name once published (FR-006);
  - "Send suggestion" is disabled offline and while sending;
  - after send, the confirmation links to `/d/$slug/suggestions`;
  - `suggestions-closed` and `suggestion-limit` problems show the copy sentences, never the API `detail`;
  - with `useFrameLanguage` mocked to `'he'`, the text and accessible names are Hebrew;
  - fields and the button are reachable by role and name (FR-015);
  - a `?pending=` payload fills the form.

### Implementation for User Story 1

- [ ] T023 [US1] `apps/api/src/repositories/ingest-jobs.repo.ts`: add `suggestionsSince(userId, deckId, since)`. One query returns `{ count, oldestAt }` (`count(*)`, `min(created_at)`) over rows where `suggestion` is true, `user_id` and `deck_id` match and `created_at > since`, on `ingest_jobs_sharer_deck_idx`. Let job insert accept `suggestion`.
- [ ] T024 [US1] Create `apps/api/src/ingest/suggestion.events.ts` in the `best-effort.events.ts` shape:
  - `'ingest.suggestion'`: `{ outcome: 'accepted' | 'refused'; reason?: 'suggestions_closed' | 'not_communal' | 'token_or_email' | 'daily_limit' | 'user_cap' }`;
  - levels: `info` for accepted, `warn` for refused;
  - fields: `requestId`, `deckId`, `userId`, plus `jobId` when accepted.
- [ ] T025 [US1] The suggest branch in `ingest.service.submit` (`apps/api/src/services/ingest.service.ts`), exactly in D619's order. It applies only to a deck member without `item.create`:
  1. `ing_` token or email-in → today's 403, reason `token_or_email`;
  2. a non-communal deck → today's 403, `not_communal`;
  3. flag off → `suggestionsClosed()`, `suggestions_closed`;
  4. `suggestionsSince(now − 24 h).count >= SUGGESTION_DAILY_CAP` → `suggestionLimit(retryAfterSeconds)` with `oldestAt + 24 h − now` (rounded up), `daily_limit`;
  5. the existing caps → 429, `user_cap`;
  6. otherwise accept, queue with `suggestion = true`, record accepted with `jobId`.
  - Non-members keep the 404 with no event. Roles with `item.create` never enter the branch.
  - 062 order kept: resolve the role with `authorize(user, deck, 'deck.read', memberships, undefined, { notASession: caller.via !== 'session' })` first, so `other_deck` and `deck_on_domain` still answer 404 before any suggest check, then branch on `can(role, 'item.create')`. The deck ref keeps the `user.scope?.deckId` fallback, so a deck-host session suggests to its own deck.
  - No worker, auto-publish or smart-share change (D622).
  - T016–T018 pass.
- [ ] T026 [US1] Run `pnpm api:openapi` (deck schema from T004/T013 and the problem types from T009; the only run before T037) and commit the regenerated `@gobbit/api-client`.
- [ ] T027 [US1] Create `apps/web/src/share/suggest-copy.ts` (`SUGGEST_COPY`): the action labels ("Suggest a card", "Your suggestions"), intro, "Send suggestion", the confirmation "Sent for review. You'll see it in Your suggestions.", the closed message, the limit message ("You've reached today's limit for suggestions to this deck. Try again tomorrow."), and the picker label "Suggest to {deck}" (English only, since `/share` stays English). Wording is in contracts/web-ui.md § Suggest form. T019 passes.
- [ ] T028 [US1] `apps/web/src/app/create-actions.ts`: suggester entries via `canSuggest` from `@gobbit/shared/authz`, labels from `SUGGEST_COPY`. T020 passes.
- [ ] T029 [US1] `apps/web/src/share/share-deck.ts`: add suggest decks to `shareableDecks` using `canSuggest`. T021 passes.
- [ ] T030 [US1] Create the route `apps/web/src/routes/d.$slug.suggest.tsx` and `apps/web/src/share/SuggestScreen.tsx`.
  - The route guards with `canSuggest(role, deck)` and otherwise redirects to `/d/$slug`. It validates the optional `pending` search param.
  - The screen renders `ShareForm` with the deck fixed (no picker) and the suggest copy, then a `ShareSent`-style confirmation. Add to `ShareForm` / `ShareSent` only the props this needs (fixed deck, copy overrides); their existing tests stay green.
  - No file picker: photos, PDF, audio and video come only from a share-target payload, rendered as `ShareForm` renders them. The AI toggle shows only for people with smart share (as on main after #239).
  - T022 passes.
  - Screenshots: phone 412 px + desktop 1280 px, light + dark (English and the local `'he'` override), compared with `ShareForm` (paste box) and `ShareSent`.
- [ ] T031 [US1] Add `/d/$slug/suggest` to `READER_ROUTES` in `apps/web/src/i18n/reader-frame.ts`, and the new route id to `apps/web/src/i18n/reader-frame.test.ts`, after `routeTree.gen.ts` regenerates. `reader-copy.test.ts` must not rise (D627).
- [ ] T032 [US1] `/share` handoff in `apps/web/src/share/ShareScreen.tsx` and `apps/web/src/share/DeckPicker.tsx`:
  - the picker shows suggest decks labelled "Suggest to {deck}" after the add decks;
  - choosing one navigates to `/d/$slug/suggest?pending=<id>`, and the payload stays in IndexedDB.
  - Tests: extend `ShareScreen.test.tsx` and `DeckPicker.test.tsx` for the option and the navigation, and check that editors and publishers see no change (FR-016, FR-017).
  - Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `DeckPicker` today.
- [ ] T033 [US1] Add the Hebrew strings from T027 to the curator table in implementation-notes.md.

**Checkpoint**: a reader suggests from the deck and from the share sheet, the proposals reach review, and every refusal is recorded.

---

## Phase 4: User Story 2 — Curators review suggestions as proposals (Priority: P1)

**Goal**: publishers see suggestions marked as such, with who sent them, and act on them as on any proposal. Each outcome is recorded.

**Independent test**: as a maintainer, find a reader's suggestion labelled "Suggestion" in review. Edit and publish it (members see the reader as creator, public pages show no creator), and discard another.

### Tests for User Story 2

- [ ] T034 [P] [US2] [int] `apps/api/test/review.int.test.ts` (D625, D626). Cover:
  - the review job summary has `suggestion: true` for a reader's suggestion and `false` for an editor's share;
  - single publish, bulk publish, merge and discard of a suggestion each write one `review.suggestion` (`published` | `merged` | `discarded`) with `deckId`, `itemId`, `jobId`, `reviewerId` and `requestId`;
  - publish and merge write `suggestion.notice` created;
  - `suggestion.notice` skipped · `not_member` when the suggester left before publish, and skipped · `account_closed` when `users.deleted_at` is set;
  - discard writes no `suggestion.notice`;
  - a discarded suggestion's photo or file asset is left unreferenced, so `media-sweep` removes it as for any discarded proposal (spec edge case "Files on a discarded suggestion");
  - a non-suggestion proposal writes neither event (FR-011, FR-013a).
- [ ] T035 [P] [US2] [int] `apps/api/test/suggestions.int.test.ts`: after publish, the member item DTO's `creator` is the suggester (no email or location), and the `toPublicItem` DTO and `/p/{slug}/i/{id}` show no creator (FR-012).
- [ ] T036 [P] [US2] [unit] `apps/web/src/review/ReviewCard.test.tsx`: a "Suggestion" label renders beside the sender when `job.suggestion` is true and is absent otherwise.

### Implementation for User Story 2

- [ ] T037 [US2] Add `suggestion: z.boolean()` to the review job summary in `packages/shared/src/schemas/ingest.ts` (the object with `sharedBy`) and select the column in the review read. Update fixtures the field breaks. Run `pnpm api:openapi`.
- [ ] T038 [US2] Create `apps/api/src/services/review.events.ts` (`review.suggestion`, `suggestion.notice`, with levels). Record both after commit in `apps/api/src/services/review.service.ts` for publish (through `apps/api/src/review/publish-proposal.ts`), bulk publish, merge and discard, only when the job has `suggestion`. The notice outcome reads the suggester's current membership and `users.deleted_at`. T034 and T035 pass.
- [ ] T039 [US2] `apps/web/src/review/ReviewCard.tsx`: an English "Suggestion" label in the existing sender line, styled with that line's existing classes. T036 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the review row's sender line today.

**Checkpoint**: US1 + US2 make a working loop: suggest → review → publish or discard.

---

## Phase 5: User Story 3 — The suggester sees what happened (Priority: P2)

**Goal**: the suggester lists their suggestions with their states and gets one in-app notice when one is published. Nothing reveals a card or category they cannot read.

**Independent test**: a reader with suggestions in three states opens "Your suggestions". Each row shows its state, a readable published one opens the card, and an unreadable or discarded one shows only the reader's own preview. Notifications shows one entry per published suggestion.

### Tests for User Story 3

- [ ] T040 [P] [US3] [int] `apps/api/test/shares.int.test.ts` (D623). This is a fix for every sharer and needs no 063 column.
  - An editor's share published by a maintainer into a maintainers-only category → `item: null`, `preview.title` = `raw.title`, state published.
  - The same rule applies to a merged share and to an unrevealed reminder.
  - A readable published share → `item` set.
  - A duplicate-held suggestion shows waiting for review with no matched card.
  - A discarded one shows not added.
  - `GET /shares/{id}` for the unreadable share also returns `item: null` and `raw.title`.
  - `GET /ingest/{id}` by that sharer returns `resultItemId: null`; a duplicate-matched share returns `dedup: null` to its sharer without `item.publish`, while a deck publisher still sees `dedup` and `resultItemId`.
  - The list shows only the caller's own jobs (FR-010, FR-013).
- [ ] T041 [US3] [int] `apps/api/test/shares.int.test.ts` (D624, after T040 in the same file). A failed reader suggestion → `canRetry: false`, and `POST /shares/{id}/retry` by the reader → 403. An editor's failed share still has `canRetry: true` (FR-005, FR-013).
- [ ] T042 [P] [US3] [int] `apps/api/test/pending.int.test.ts` (D626). Cover:
  - `published` lists the caller's suggestions published or merged within `SUGGESTION_NOTICE_DAYS`, newest first, capped at `PENDING_LIST_MAX`;
  - one older than 14 days, a discarded one, and one on a deck the caller left are absent;
  - an unreadable card gives `itemId: null` and the share's own title;
  - the section appears even when there are no pending `items` (no early return);
  - the bell count is unchanged (it counts items only) (FR-013a, SC-008).
- [ ] T043 [P] [US3] [unit] `apps/web/src/shares/suggestions-copy.test.ts` and `apps/web/src/notifications/suggestion-copy.test.ts` (copy rules).
- [ ] T044 [P] [US3] [unit] New file `apps/web/src/shares/SuggestionsScreen.test.tsx`. Cover:
  - title "Your suggestions";
  - the states processing, waiting for review, published, not added and failed, with no retry button;
  - a published row with `item` links to the card, and one without shows only the state and preview;
  - the empty state "Nothing suggested yet." links to `/d/$slug/suggest`;
  - Hebrew when the frame is `'he'`;
  - list semantics and names (FR-013, FR-015).
- [ ] T045 [P] [US3] [unit] `apps/web/src/notifications/NotificationsScreen.test.tsx`. Cover:
  - a "Your suggestions" section only when `published` is non-empty;
  - the entry reads "Published in <bdi>{deck}</bdi>: {title}", or "your suggestion" when there is no title;
  - it is a `NavLink` to `/i/{itemId}` when `itemId` is set and plain text otherwise;
  - the bell is unchanged.

### Implementation for User Story 3

- [ ] T046 [US3] D623 in `summarize()` in `apps/api/src/services/shares.service.ts` (serves `list`, `get` and `retry`; pass the caller's role in, which T047 reuses), with a readable-refs read in `apps/api/src/repositories/items.repo.ts` (status `published`, `visibleCategoriesWhere(role)`, `itemRevealedWhere`). It attaches `item` only when readable, otherwise uses `raw.title`. In `ingest.service.get` (`apps/api/src/services/ingest.service.ts`), keeping 062's scoped-session 404, for a sharer without `item.publish`, return `dedup: null` and `resultItemId` only when the same readable-refs read finds the card, else null. T040 passes.
- [ ] T047 [US3] D624 in `apps/api/src/services/shares.service.ts`: `canRetryJob` returns false for a `suggestion` job when the caller lacks `item.create`. The retry route keeps its `item.create` check. Needs T001. T041 passes.
- [ ] T048 [US3] Pending section, per contracts/api.md § GET /me/pending:
  - add `publishedSuggestionSchema` and `published` to `pendingListSchema` in `packages/shared/src/reminders/pending.ts`;
  - add `publishedSuggestionsFor(userId, since)` to `ingest-jobs.repo.ts`, using `ingest_jobs_user_idx`, current memberships only — the `memberOf` list already filtered by `user.scope` (062), so a deck host lists only its own deck;
  - add the section to `apps/api/src/services/pending.service.ts`, with no early return before it and the D623 readability rule for `itemId` and `title`;
  - run `pnpm api:openapi`;
  - T042 passes.
- [ ] T049 [US3] Create `apps/web/src/shares/suggestions-copy.ts` and `apps/web/src/notifications/suggestion-copy.ts` (contracts/web-ui.md wording). T043 passes. Add the Hebrew strings to the curator table.
- [ ] T050 [US3] Create the route `apps/web/src/routes/d.$slug.suggestions.tsx` and `apps/web/src/shares/SuggestionsScreen.tsx`. The route guards with `canSuggest` and otherwise redirects to `/d/$slug`. The screen renders `SharesScreen` / `ShareRow` for that deck with the suggester copy, adding only the props needed (copy, no retry). Add the route id to `READER_ROUTES` and `reader-frame.test.ts`. T044 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark (English and the local `'he'` override), compared with `SharesScreen`.
- [ ] T051 [US3] `apps/web/src/notifications/NotificationsScreen.tsx`: the "Your suggestions" section from `published`, copied from the `ComingUp` section. The bell count source is unchanged. T045 passes. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the `ComingUp` section.

**Checkpoint**: all four stories work on their own and together.

---

## Phase 6: Journey

- [ ] T052 [e2e:full] New file `e2e/tests/full/suggestions.spec.ts` (`@full`, D630). It is self-contained: fresh users through the mailbox, and its own `smoke-<id>` communal deck.
  - **Happy path**: the owner switches "Members can suggest cards" on in settings. The reader opens the deck, then "Suggest a card", sends a link and a line, and sees the confirmation. The maintainer sees the proposal with "Suggestion" and publishes it into a public category. The reader sees the Notifications entry open the card, and "Your suggestions" shows Published.
  - **Negative paths**: the owner switches it off, so the reader has no create entries on reload, and a send from an open form shows "This deck isn't taking suggestions right now.". A reader of a shared deck has no create menu.
  - Use roles and names, not CSS selectors.

---

## Phase 7: Close-out

**Purpose**: keep the repository's docs and gates true.

- [ ] T053 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int && pnpm budget`. The two new routes are lazy, and the web bundle stays ≤ 150 KB gzip.
- [ ] T054 `pnpm test:e2e --grep @full` passes `suggestions.spec.ts`, and the `@smoke` suite still passes.
- [ ] T055 [P] `docs/design/ingestion.md`: a "Suggestions" section covering the gate order, the marker column, the cap, the notice and the shares fix. Add a runbook entry: raise or lower `SUGGESTION_DAILY_CAP`; switching a deck's flag off is the immediate stop; the `daily_limit` alert. Copy the "Deviations" from implementation-notes.md. In the `infra/README.md` event tables (Event · Query · Alert when), add `ingest.suggestion` (alert: refused · `daily_limit` > 20/h across decks), `deck.suggestions`, `review.suggestion` and `suggestion.notice`, matching the plan's Accountability table (constitution VIII).
- [ ] T056 [P] `docs/adr.md` ADR-096, "Suggesting is a proposal through the share door, gated per deck" (D617–D619, D626, D627). In `docs/architecture.md`, add one index row and at most one line in the ingestion summary, and keep the file < 250 lines.
- [ ] T057 [P] README.md: the `SUGGESTION_DAILY_CAP` env row (T008) is present and accurate. Add a `CLAUDE.md` Ingestion ground-rules clause: readers suggest only through `ingest.service.submit`'s suggest branch, on communal decks with `decks.suggestions_open`, session only, `ingest_jobs.suggestion`, never auto-published (D617–D627, ADR-096).
- [ ] T058 [P] In `PLAN.md` Phase 16, link this spec beside the "Suggesting is a communal-deck setting" rule and mark the "Suggesting" TBD bullet decided (063). `community-go-list.md` H5 Tracking: start entry now, tick on merge, and put deviations and additions in the progress log. Tick demos only after running them on the deployed instance.
- [ ] T059 Run `quickstart.md` steps 1–12 on a local stack. Check Hebrew (the note after step 12) through render tests until 061 T053 lands.
- [ ] T060 `/speckit-converge` until it reports Converged, then `/ponytail:ponytail-review` before the PR.

---

## Dependencies & Execution Order

- **Phase 1** blocks everything. T002 needs T001. T007 needs T006. T004, T005, T009 and T010 are parallel.
- **US4 (Phase 2)** needs T001–T004. Its web task T014 needs T026's regenerated client.
- **US1 (Phase 3)** needs Phase 1. Its integration tests set the flag through a factory, so it doesn't wait on US4's route, but T052 does. Order: T023 → T024 → T025 → T026, then the web tasks T027 → T028/T029 → T030 → T031 → T032.
- **US2 (Phase 4)** needs T025, because suggestions must exist to review.
- **US3 (Phase 5)**: T040 and T046 (the D623 shares fix) depend on nothing in 063 and can ship first as PR 1. T041 and T047 (D624) need T001's `suggestion` column. T048 needs T038's notice semantics only for the integration fixtures. T050 needs T031's frame entry pattern.
- **Journey (Phase 6)** needs every story.
- **Close-out** comes last.

### Within each story

Tests first (failing) → schema/repo → service → `api:openapi` → web copy → components/routes → frame list.

### Parallel examples

- Phase 1: T003, T004, T005, T006, T009, T010 together.
- US1 tests: T016, T017, T018 (different int files) and T019–T022 (different web files) together.
- US3 tests: T040, T042, T043, T044, T045 together (T041 follows T040 in the same file).
- Docs: T055–T058 together.

## Implementation strategy

1. **PR 1** (optional, can go first): T040 and T046. This is a standalone privacy fix for every sharer.
2. **PR 2** (API): Phase 1, then the API tasks of US4, US1, US2 and US3. It deploys inert because every deck's flag is off.
3. **PR 3** (web): the web tasks, the journey and close-out. The MVP is US4 + US1 + US2 (suggest, review, switch). US3 completes the loop for suggesters.

## Notes

- Log decisions the plan did not make, and deviations, in `implementation-notes.md` as you go.
- Commit after each task or logical group (`feat(api): …`, `feat(web): …`, `test(e2e): …`).
- Never put a person's address, text or URL in an event. Use ids only.
