---

description: "Task list for 056 Survey cards"
---

# Tasks: Survey cards

**Input**: Design documents from `/specs/056-survey-cards/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: required (constitution V).

- Every task that adds logic has a matching test task.
- Every row of the plan's traceability table maps to a test task below, except FR-032 (bulk import unchanged), which the plan marks "none needed: no code changes".

**Organization**: tasks are grouped by user story. Each phase names its rollout PR (plan § Rollout):

- **PR1**: backend type, including the visitor rule (deny by default);
- **PR2**: web;
- **PR3**: visitors on;
- **PR4**: ingestion.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2, US3, US3a, US4, US5, US6 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]`
- **UI tasks** name their sibling from the plan's UI reference line. Each ends with "screenshots: phone
  412 px + desktop 1280 px, light + dark, compared with <sibling>" (constitution X); without
  screenshots the task is blocked.

---

## Phase 1: Foundational (Blocking Prerequisites) — PR1

**Purpose**: the `survey` type in the DB and `@gobbit/shared`, the pure rules, the limits, the new
permission, and the visitor rule (which denies by default) so that no survey is ever public before
the flags exist.

### Database

- [X] T001 Add `survey` to `itemTypes` in packages/shared/src/enums.ts. `item_type` in packages/db/src/schema/common.ts follows through `itemTypes`. Then update the enum sync expectation in packages/shared/src/enums.test.ts
- [X] T002 [P] New Drizzle table in packages/db/src/schema/survey-responses.ts, exported from packages/db/src/schema/index.ts:
  - **Columns**:
    - `id uuid PK gen_random_uuid()`;
    - `item_id uuid NOT NULL`, FK `items` ON DELETE CASCADE;
    - `user_id uuid NULL`, FK `users` ON DELETE SET NULL;
    - `choices smallint[] NOT NULL`;
    - `other text NULL`;
    - `created_at timestamptz(3) NOT NULL DEFAULT now()`.
  - **Constraints**:
    - `survey_responses_once_uq` UNIQUE `(item_id, user_id)`;
    - `survey_responses_other_chk`: `other IS NULL OR char_length(other) BETWEEN 1 AND 200`;
    - `survey_responses_some_chk`: `cardinality(choices) > 0 OR other IS NOT NULL`;
    - `survey_responses_index_chk`: `choices <@ ARRAY[0,1,2,3,4,5,6,7,8,9]::smallint[]`.
  - No `deck_id` (pruned, research.md).
- [X] T003 [P] Add `surveys_public boolean NOT NULL DEFAULT false` to packages/db/src/schema/decks.ts, with CHECK `decks_surveys_public_chk`: `NOT surveys_public OR kind = 'communal'`
- [X] T004 Run `pnpm db:generate` → packages/db/migrations/0032_surveys.sql. Then hand-add the following, comparing the enum as `type::text = 'survey'` (a new enum value can't be used in the same transaction):
  - `items_survey_payload_chk` (type survey):
    - `answers` is an array with `jsonb_array_length` between 2 and 10;
    - `multi`, `allowOther`, `noDeadline`, `resultsOpen`, `anonymous` and `showToVisitors` are booleans;
    - `NOT noDeadline OR (resultsOpen AND deadline IS NULL)`.
  - `items_survey_deadline_chk`: `type::text <> 'survey' OR status = 'proposed' OR ((payload->>'deadline') IS NOT NULL) <> (payload->>'noDeadline')::boolean`.
  - Re-create `items_cover_chk` with `'survey'` in its type list.
  - Re-create `ingest_jobs_auto_publish_chk` with `held_survey`.
  - Re-create `item_search_text` from its latest definition (`0025_media_cards.sql`), adding `WHEN 'survey' THEN jsonb_build_object('answers', payload->'answers')`.
- [X] T005 Hand-write packages/db/migrations/down/0032_surveys.down.sql, in this order:
  1. refuse while any `items.type::text = 'survey'` row exists;
  2. drop `survey_responses`;
  3. drop `decks.surveys_public` and its CHECK;
  4. drop the two survey CHECKs;
  5. restore the previous `items_cover_chk` and `ingest_jobs_auto_publish_chk`;
  6. restore the 0025 `item_search_text`.

  The enum value stays.
- [X] T006 [P] [int] Add these cases to packages/db/test/migrations.int.test.ts:
  - the round trip, and the down file refusing while a survey exists;
  - each CHECK refusing a bad row by direct SQL:
    - a published survey with neither deadline nor noDeadline;
    - noDeadline with closed results;
    - 1 answer and 11 answers;
    - an Other text of 201 characters;
    - empty choices with no Other;
    - an index of 10;
    - `surveys_public` on a shared deck;
  - a second response row for the same `(item_id, user_id)` refused.

### Shared (`@gobbit/shared`)

- [X] T007 [P] Limits in packages/shared/src/surveys/constants.ts, each the hard cap:
  - `SURVEY_ANSWERS_MAX = 10`;
  - `SURVEY_ANSWERS_MIN = 2`;
  - `SURVEY_ANSWER_MAX = 100` (code points);
  - `SURVEY_OTHER_MAX = 200`;
  - `SURVEY_DEADLINE_MAX_DAYS = 365`.
- [X] T008 `surveyPayloadSchema` (strict) in packages/shared/src/surveys/schema.ts. Fields:
  - `answers`: `string[]`, `SURVEY_ANSWERS_MIN`–`SURVEY_ANSWERS_MAX` entries; each trimmed, 1–`SURVEY_ANSWER_MAX` code points; unique ignoring case; plain text;
  - `multi`: default false;
  - `allowOther`: default false;
  - `deadline`: ISO instant with offset, or null;
  - `noDeadline`: default false, and true ⇒ `deadline = null` and `resultsOpen = true`;
  - `resultsOpen`: default false;
  - `anonymous`: default **true**;
  - `showToVisitors`: default false.

  Also in this task:
  - register `payloadSchemas.survey` in packages/shared/src/schemas/payloads.ts;
  - add the `Item.survey` DTO (`{ open, resultsVisible, total: number|null, results: {counts:number[]; other:number}|null, mine: {choices:number[]; other:string|null}|null }`), and `PublicItem.survey` (`{ open, deadline, results: {counts, other, total}|null }`), in packages/shared/src/schemas/item.ts;
  - add the response body (`{ choices: number[], other?: string }`) and the results-detail DTO (`{ otherTexts: string[]; named: null | { byAnswer: (string|null)[][]; other: {username: string|null; text: string}[] } }`) in packages/shared/src/surveys/;
  - add the subpath export `@gobbit/shared/surveys` in packages/shared/package.json.
- [X] T009 `surveyResultsVisible({ payload, now, canManage })` (= canManage OR resultsOpen OR a passed deadline) and `surveyOpen({ status, deletedAt, payload, now })` in packages/shared/src/survey-rules/index.ts. It is zod-free, with the subpath export `@gobbit/shared/survey-rules`
- [X] T010 [P] `surveyPublicPayload(payload)` allow-list in packages/shared/src/surveys/public-payload.ts. It keeps `answers`, `multi`, `allowOther`, `deadline` and `noDeadline`
- [X] T011 [P] Shared list changes:
  - `PERMISSION_MATRIX` gets `'survey.manage': ['owner', 'maintainer']` in packages/shared/src/authz/can.ts;
  - `itemEventFields` gains `answers`, `choices`, `anonymous`, `deadline`, `results` and `visitors` in packages/shared/src/events/constants.ts;
  - `coverItemTypes` gains `survey` in packages/shared/src/card-cover/index.ts;
  - the `held_survey` outcome goes in packages/shared/src/ingest/constants.ts;
  - `surveysPublic: boolean` goes in `Deck` in packages/shared/src/schemas/deck.ts, and `toDeckDto` returns it in apps/api/src/lib/mappers.ts (the PATCH field comes in PR3, T063).
- [X] T012 [P] [unit] Shared tests:
  - packages/shared/src/surveys/schema.test.ts: FR-002, FR-003, FR-005, FR-005a. Defaults, 1/11 answers, 101 code points, duplicates ignoring case, noDeadline with closed results refused;
  - packages/shared/src/survey-rules/index.test.ts: FR-017/018 and FR-034 (results open at the deadline as a read-time rule), open/closed at the deadline instant;
  - packages/shared/src/surveys/public-payload.test.ts;
  - `survey.manage` rows in packages/shared/src/authz/can.test.ts (FR-008).

### API plumbing

- [X] T013 Survey limits are code constants in `@gobbit/shared/survey-constants`, no env vars (FR-035): `SURVEY_ANSWERS_MAX`, `SURVEY_ANSWER_MAX`, `SURVEY_OTHER_MAX`, `SURVEY_DEADLINE_MAX_DAYS` are used directly by the service, ingestion and web; no README, Compose or CHANGELOG entry.
- [X] T014 Visitor rule (D525), which denies by default:
  - **SQL clause**: `itemRevealedWhere(null)` in apps/api/src/access/visibility.ts adds `items.type::text <> 'survey' OR (items.payload->>'showToVisitors' = 'true' AND EXISTS (SELECT 1 FROM decks d WHERE d.id = items.deck_id AND d.kind = 'communal' AND d.surveys_public))`.
  - **Share previews**: `shareMode()` in apps/api/src/share/mode.ts applies the same rule. `ShareSubject` gains `deckKind`, `surveysPublic` and `showToVisitors`, filled by the share repository record in apps/api/src/share/share.service.ts.
- [X] T015 [P] [int] apps/api/test/surveys-public.int.test.ts, part 1. Insert surveys by factory or SQL into a public communal deck with public categories, and assert they are absent from every surface while `surveys_public` is false:
  - the public list;
  - `isVisibleTo` (permalink and the public API);
  - public search;
  - the sitemap;
  - category counts;
  - `/s/{id}` (private preview).

  Add `mode.test.ts` survey cases in apps/api/src/share/mode.test.ts.
- [X] T016 [P] Make PR1 typecheck with survey out of the picker:
  - survey entries in `TYPE_LABELS`, `TYPE_HINTS` and `TYPE_ICONS` (apps/web/src/editor/composer/type-tiles.ts), with a `survey` icon in apps/web/src/ui/icons/icon-paths.ts;
  - `SECTION_TITLES` (apps/web/src/editor/composer/composer-sections.ts);
  - `fieldsByType` (apps/web/src/editor/fields/registry.ts) pointing at a placeholder until T032;
  - a `survey` case in apps/api/src/public/render-item.ts that renders title and body only, until T068;
  - `HELD_REASON` in apps/web/src/review/held-line.ts gets `held_survey: 'set a deadline first'` (it is keyed by `HeldOutcome`);
  - any other exhaustive `Record` that `pnpm typecheck` reports.

  `CREATABLE_TYPES` stays unchanged.

**Checkpoint**: the `survey` type exists in the DB and in shared code, and no public surface can show one.

---

## Phase 2: User Story 1 - Ask the deck a question (P1) 🎯 MVP — PR1 (API) + PR2 (web)

**Goal**: owners and maintainers create, edit and manage surveys in shared and communal decks.

**Independent Test**: as a maintainer, create a survey with 3 answers and a deadline; it is saved and
shown in the deck with its question, answers and deadline.

### Tests for User Story 1

- [X] T017 [US1] [int] Create and update in apps/api/test/surveys.int.test.ts:
  - **Create** (FR-001, FR-002, FR-004, FR-005, FR-006): create as owner or maintainer → 201. These are refused:
    - a personal deck → 422 `survey-personal-deck`;
    - an empty title → 422 `title`;
    - 1 answer, 11 answers, an empty or 101-code-point answer, or duplicates ignoring case → 422 `payload.answers`;
    - a missing deadline without noDeadline, a past deadline, a deadline beyond `SURVEY_DEADLINE_MAX_DAYS`, or a deadline together with noDeadline → 422 `payload.deadline`;
    - closed results with noDeadline → 422 `payload.resultsOpen`.
  - **Decision events**: each refusal above writes `survey.write` `refused` with its reason (`personal_deck`, `deadline_past`, `deadline_too_far`); a locked-field PATCH writes `locked_field`.
  - **Update**: the deadline is checked only when it changes (an untouched passed deadline doesn't block a body edit).
  - **Limits**: the answer cap is applied (FR-035).
  - **Type change** to or from survey → 409 `type-change-not-supported` (FR-007).
  - **Prune** removes responses; **undelete** keeps them.
- [X] T018 [US1] [int] `survey.manage` in apps/api/test/surveys.int.test.ts (FR-008, SC-003). An editor is refused 403 on:
  - `POST /decks/{id}/items` (survey);
  - `PATCH /items/{id}`;
  - archive, restore, delete and undelete.

  Each refusal writes `survey.write` `refused` · `role`. A maintainer is allowed on each.
- [X] T019 [US1] [int] Search and log in apps/api/test/surveys.int.test.ts:
  - an answer text finds the survey in member search (FR-026);
  - `item_events.changes` names the D527 groups on a survey edit (FR-033).
- [X] T020 [P] [US1] [unit] Unit tests:
  - `diffFields` survey groups in apps/api/src/events/diff-fields.test.ts;
  - `payloadText` lists answers in apps/api/src/ai/payload-text.test.ts (FR-027).
- [X] T021 [P] [US1] [unit] Editor draft tests in apps/web/src/editor/survey-draft.test.ts:
  - draft ↔ payload;
  - `checkSurvey` mirrors every server rule, with errors keyed `payload.answers.N`, `payload.deadline` and `payload.resultsOpen`;
  - noDeadline clears the deadline and forces open results.
- [X] T022 [P] [US1] [unit] `SurveyFields` in apps/web/src/editor/fields/SurveyFields.test.tsx:
  - add, move and remove answers (remove disabled at the min, add disabled at the max);
  - noDeadline disables the deadline and the Results radios;
  - Anonymous is on by default;
  - Show to visitors appears only when `deck.surveysPublic`.
- [X] T023 [US1] [e2e:smoke] In e2e/tests/smoke/editor.spec.ts: a maintainer (`member(deck, 'maintainer')`) creates a survey with 3 answers and a deadline; the card shows the question, the answers and "Closes …". The reader half is in T035. Ships in PR2

### Implementation for User Story 1

- [X] T024 [US1] `surveys.checkPayload(input, { before, limits, now, hasResponses })` in apps/api/src/services/surveys.service.ts:
  - limits from env;
  - an empty title refused;
  - the deadline checked only when set or changed (future, ≤ `SURVEY_DEADLINE_MAX_DAYS`);
  - the locks once `hasResponses` (`answers`, `multi`, `allowOther`, `anonymous` and `noDeadline` unchanged; the deadline only later and only while in the future; `resultsOpen` only false → true) → 409 `survey-locked` naming the field.

  Also write the `survey.write` refusal logger in apps/api/src/services/surveys.events.ts.
- [X] T025 [US1] `surveys.repo` in apps/api/src/repositories/surveys.repo.ts: `hasResponses(itemId)` (`EXISTS`) and `lockItem(tx, itemId, 'update' | 'share')`
- [X] T026 [US1] Wire into apps/api/src/services/items.service.ts:
  - a `survey.manage` check on create, update, archive, restore, delete and undelete of a survey (403 + `survey.write` `role`);
  - personal deck → 422 `survey-personal-deck`;
  - `checkPayload` on create, and on update under `SELECT … FOR UPDATE` on the item row (D519);
  - a type change to or from survey refused.
- [X] T027 [P] [US1] `SURVEY_FIELD_GROUPS` in apps/api/src/events/diff-fields.ts: `answers`, `choices` (multi or allowOther), `anonymous`, `deadline` (deadline or noDeadline), `results`, `visitors`
- [X] T028 [P] [US1] The `survey` case in apps/api/src/ai/payload-text.ts lists the answers
- [X] T029 [US1] `pnpm api:openapi` (regenerate @gobbit/api-client)
- [X] T030 [US1] Picker for owners and maintainers. The sibling is the Event tile.
  - Add `survey` after `event` in `CREATABLE_TYPES` (apps/web/src/editor/creatable-types.ts), with the hint "Ask the deck a question".
  - Hide it when `deckKind === 'personal'` in apps/web/src/editor/composer/TypeTiles.tsx and TypeChooser.tsx.
  - Pass `deckKind` and `role` from apps/web/src/routes/d.$slug.new.tsx.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the Event tile.
- [X] T031 [US1] `editor/survey-draft.ts` (apps/web/src/editor/survey-draft.ts):
  - draft ↔ payload;
  - zod-free `checkSurvey`, using limits from `@gobbit/shared/surveys` constants through a zod-free import;
  - wired into the switch in apps/web/src/editor/validate.ts;
  - a sample payload in apps/web/src/editor/sample-payloads.ts.
- [X] T032 [US1] Lazy `SurveyFields` in apps/web/src/editor/fields/SurveyFields.tsx, registered in fields/registry.ts:
  - **Answer rows**: copy the `CalcFields` rows, with `LimitMeter` at 100.
  - **Checkboxes**: "Allow more than one answer", "Allow Other", "No deadline", "Anonymous answers" and "Show to visitors", in `label.card-editor__choice` as in `EventFields`.
  - **Deadline**: `datetime-local` with the zone hint, as `EventFields` Starts.
  - **Results**: Open/Closed radios as the `ReminderFields` "Who can dismiss" fieldset.
  - **Locked fields**: disabled with "Locked: people have answered" when the item has responses (`survey.total` > 0 or a 409 `survey-locked`); the deadline input's `min` is the current deadline.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `CalcFields` and `EventFields`.

**Checkpoint**: an owner or maintainer creates and edits a survey; an editor is refused by the API.

---

## Phase 3: User Story 2 - Answer a survey (P1) — PR1 (API) + PR2 (web)

**Goal**: every member who can read a survey answers it once.

**Independent Test**: as a reader, answer an open survey once; the card shows the reader's answer
and accepts no other.

### Tests for User Story 2

- [X] T033 [P] [US2] [int] `POST /items/{id}/survey-response` in apps/api/test/surveys.int.test.ts:
  - **Success** (FR-010, FR-014): a reader answers → 201 with `survey.mine`; another device (a second session) sees `mine`.
  - **Refusals** (FR-011, FR-012, FR-013):
    - a second answer → 409 `survey-already-answered`;
    - **two concurrent submits** → one 201 and one 409;
    - single choice with 0 or 2 picks, multi with 0 picks and no Other, an out-of-range or repeated index → 422 `choices`;
    - Other when not allowed, empty, or over `SURVEY_OTHER_MAX` → 422 `other`;
    - a deadline that has passed → 409 `survey-closed`;
    - proposed, archived or deleted → 409 `survey-not-published`;
    - a hidden category → 404;
    - no session → 401.
  - **Leave and rejoin**: a member who left and rejoined still can't answer again.
  - **Locks** (FR-016): an **edit racing a response** serialises; after the response, a locked-field PATCH → 409 `survey-locked`, and body and category edits still save.
  - **Logging**: responses never appear in `item_events`; each outcome above writes `survey.response` (`accepted`, or `refused` with `closed`, `already_answered`, `not_published` or `invalid`), with no choice or Other text.
- [X] T034 [P] [US2] [unit] `SurveyCard` answer states in apps/web/src/surveys/SurveyCard.test.tsx (FR-014, FR-015):
  - radio vs checkbox;
  - Other reveals the input;
  - "You answered: …" when `mine` is set;
  - closed shows no form;
  - offline disables Send with `OFFLINE_REASON` and keeps the picks;
  - inert in preview;
  - problem types map to copy.
- [X] T035 [US2] [e2e:smoke] Add to e2e/tests/smoke/editor.spec.ts, after T023: a reader (`member(deck, 'reader')`) opens the survey, picks an answer and sends it; the card shows "You answered: …" and no form. Ships in PR2

### Implementation for User Story 2

- [X] T036 [US2] `surveys.repo.insertResponse(tx, { itemId, userId, choices, other })`, mapping the unique violation of `survey_responses_once_uq` to 409 `survey-already-answered`. Also `statesFor(userId, itemIds)`: one grouped query for counts per index (`unnest`), the Other count, the total and the caller's row. In apps/api/src/repositories/surveys.repo.ts
- [X] T037 [US2] `surveys.respond(actor, itemId, body)` in apps/api/src/services/surveys.service.ts:
  - `item.read` + visibility (otherwise 404);
  - `SELECT … FOR SHARE` on the item;
  - the checks, using the DB clock: not published, closed, invalid shape (choices sorted and distinct, Other trimmed);
  - the insert;
  - a `survey.response` decision event (`accepted`, or `refused` with `closed`, `already_answered`, `not_published`, `invalid`) in surveys.events.ts.

  It returns the Item.
- [X] T038 [US2] Route `POST /items/{id}/survey-response` with OpenAPI in apps/api/src/routes/items.ts. The body schema comes from `@gobbit/shared/surveys`; the answer is 201 `Item`
- [X] T039 [US2] `surveyStates` callback in apps/api/src/services/item-dtos.ts and apps/api/src/lib/mappers.ts. It is batched through `statesFor`, attaches `Item.survey.open` and `mine` on member paths only, and runs `pnpm api:openapi`
- [X] T040 [US2] Lazy `SurveyCard` in apps/web/src/surveys/SurveyCard.tsx + surveys.css, loaded through apps/web/src/cards/CardBody.tsx as `CalcCard` is. Sections:
  - cover, title and body;
  - the status line, reusing `.event-status`;
  - the answer form: a radio or checkbox fieldset, Other with `LimitMeter` at 200, and a "Send answer" `Button`;
  - "You answered: …".

  Uses `useMinuteClock` and invalidates the item query once when the deadline passes.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the event card.
- [X] T041 [US2] `useSurveyResponse` in apps/web/src/surveys/use-survey-response.ts, calling the route through apps/web/src/api/survey-response.ts (as apps/web/src/api/event-mute.ts):
  - not optimistic, as `use-dismiss`;
  - disabled offline with `OFFLINE_REASON`;
  - updates the item in the cache from the 201 body.

  Add survey problem copy to apps/web/src/api/problem-messages.ts.

**Checkpoint**: Stories 1 and 2 together are the smallest useful slice.

---

## Phase 4: User Story 3 - See the results when the creator allows it (P1) — PR1 (API) + PR2 (web)

**Goal**: results follow the open or closed setting, the deadline, and an early reveal.

**Independent Test**: create a closed-results survey and answer it as two members. A reader sees no
counts, while the creator and a maintainer do. After the deadline, or a reveal, the reader sees them
too.

### Tests for User Story 3

- [X] T042 [P] [US3] [int] Results in apps/api/test/surveys.int.test.ts:
  - **Visibility** (FR-017, FR-018, FR-021, SC-004):
    - a closed survey → reader DTO has `total: null` and `results: null`, also in the list and search answers; the maintainer and owner get counts;
    - a demoted creator gets null;
    - after the deadline (DB time moved, or a deadline seconds away) the reader gets counts;
    - open results → everyone gets counts.
  - **Reveal** (FR-019): PATCH `resultsOpen` true by a maintainer → reveal, plus `item_events ∋ results` and `survey.reveal`; true → false afterwards → 409 `survey-locked`; an editor → 403.
  - **Detail route** (FR-020): `GET /items/{id}/survey-results` → 403 `survey-results-hidden` while hidden; once visible, `otherTexts` ordered by text and `named: null` on anonymous surveys.
- [X] T043 [P] [US3] [unit] `SurveyCard` results in apps/web/src/surveys/SurveyCard.test.tsx:
  - rows with count, percentage and bar (bar `aria-hidden`);
  - "Other: N";
  - "N people answered";
  - the hidden line "Results show when the survey closes";
  - "See Other answers" loads the detail.
- [X] T044 [US3] [e2e:full] Create e2e/tests/full/surveys.spec.ts with the closed-results journey: a maintainer creates a closed-results survey, a reader answers and sees "Results show when the survey closes", the maintainer uses Show results now, and the reader then sees the bars. Ships in PR2

### Implementation for User Story 3

- [X] T045 [US3] Results on the item:
  - `statesFor` results go through `surveyResultsVisible` (`canManage` = `can(role, 'survey.manage')`) in apps/api/src/services/item-dtos.ts, setting `resultsVisible`, `total` and `results` (null while hidden);
  - a reveal in `items.service` update (`resultsOpen` false → true) writes the `survey.reveal` decision event.
- [X] T046 [US3] `surveys.repo.resultsDetail(itemId)` (Other texts ordered by `other`) and `surveys.resultsDetail(actor, itemId)` (403 `survey-results-hidden` while hidden). Route `GET /items/{id}/survey-results` in apps/api/src/routes/items.ts, then `pnpm api:openapi`
- [X] T047 [US3] Results section of `SurveyCard`:
  - bars copy the `.browse-top__progress` track and fill (apps/web/src/browse/browse.css:57–72), with the RTL origin rule;
  - "See Other answers" (ghost `Button`) uses apps/web/src/api/survey-results.ts.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `.browse-top__progress`.
- [X] T048 [US3] "Show results now" in apps/web/src/cards/CardActionBar.tsx:
  - shown when `can(role, 'survey.manage')`, results are closed and the deadline is in the future;
  - a confirm that copies `DismissDialog` ("Show results to everyone now? This can't be undone.");
  - PATCHes `resultsOpen: true`;
  - disabled offline.

  Add a unit case in CardActionBar.test.tsx. Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `DismissDialog`.

**Checkpoint**: Stories 1–3 (all P1) work.

---

## Phase 5: User Story 3a - Ask a question with names on the answers (P2) — PR1 (API) + PR2 (web)

**Goal**: named surveys show usernames, and say so in bold.

**Independent Test**: create a survey with anonymous answers off. The card shows the bold notice. A
member with a username answers, and their username appears in the results. A member without a
username can't answer.

### Tests for User Story 3a

- [X] T049 [P] [US3a] [int] Named surveys in apps/api/test/surveys.int.test.ts (FR-020a, FR-020b, SC-005):
  - a member with no username → 422 `survey-username-required`;
  - `named.byAnswer` and `named.other` hold usernames only (no email, profile name or user id);
  - a removed member → `null`;
  - a member who cleared their username → `null`;
  - anonymous surveys never return `named`;
  - Anonymous can't change once answered → 409 `survey-locked`.
- [X] T050 [P] [US3a] [unit] `SurveyCard` named states in apps/web/src/surveys/SurveyCard.test.tsx:
  - the bold notice shows before and after answering;
  - no username → the fieldset is disabled, with the message and a `/settings/profile` link;
  - "See who answered" lists usernames, and `null` shows as "Member".
- [X] T051 [US3a] [e2e:full] Add to e2e/tests/full/surveys.spec.ts (named journey): a survey with Anonymous answers off shows the bold notice; a member without a username sees the disabled form and the profile link; after setting one they answer, and "See who answered" lists them. Ships in PR2

### Implementation for User Story 3a

- [X] T052 [US3a] API for named surveys:
  - `respond` refuses `anonymous = false` when the caller has no username (`survey.response` refused `username_required`);
  - `resultsDetail` joins `users.username` where `deleted_at IS NULL` on named surveys only, in apps/api/src/services/surveys.service.ts and apps/api/src/repositories/surveys.repo.ts.
- [X] T053 [US3a] Named UI in `SurveyCard`:
  - the notice "Not anonymous: your username shows with your answer", in bold, copying `.reminder-status--warning`;
  - the no-username block, with the username read from `meQuery`;
  - "See who answered".

  Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the reminder warning status.

---

## Phase 6: User Story 4 - Editors see Survey but can't use it (P2) — PR2

**Goal**: editors see the type disabled, with a reason reachable by mouse, touch, keyboard and
screen reader.

**Independent Test**: as an editor, open the type picker. Survey shows disabled, with its reason on
hover, tap and keyboard focus. As a maintainer it is enabled.

### Tests for User Story 4

- [X] T054 [P] [US4] [unit] Disabled tile in apps/web/src/editor/composer/TypeTiles.test.tsx (FR-009, SC-007):
  - the editor's tile has `aria-disabled="true"`, ignores clicks, and has an `aria-describedby` hint plus `data-tip`/`data-tip-tap`;
  - the maintainer's tile is enabled.
- [X] T055 [P] [US4] [unit] In apps/web/src/editor/composer/pick-start-type.test.ts: `?type=survey` returns to the chooser for an editor and in a personal deck
- [X] T056 [US4] [e2e:full] Add to e2e/tests/full/surveys.spec.ts (editor journey): as an editor the Survey tile is disabled and its reason shows on keyboard focus and tap; `?type=survey` returns to the chooser. Ships in PR2

### Implementation for User Story 4

- [X] T057 [US4] Disabled Survey tile for roles without `survey.manage` in apps/web/src/editor/composer/TypeTiles.tsx. It copies the Media tile when images are off (`TypeTiles.tsx:56–87`) plus the tooltip `data-tip`/`data-tip-tap` (apps/web/src/styles.css:613–690). The hint is "Only deck admins (owners and maintainers) can create surveys". Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with the Media tile when images are off
- [X] T058 [US4] Deep-link guard in apps/web/src/editor/composer/pick-start-type.ts (and apps/web/src/editor/composer/use-start-screen.ts if it reads the param)

---

## Phase 7: User Story 5 - Show a survey to visitors of a public communal deck (P3) — PR3

**Goal**: owners let chosen surveys show on public pages, with counts only and no way to answer.

**Independent Test**: on a public communal deck with the setting on, a survey with "Show to visitors"
on appears on its public page without a form. A survey without the flag, or on a deck with the
setting off, appears nowhere.

### Tests for User Story 5

- [X] T059 [P] [US5] [int] apps/api/test/surveys-public.int.test.ts, part 2:
  - **Deck flag** (FR-022, FR-023, FR-024, FR-025, SC-006):
    - `PATCH /decks/{id}` `surveysPublic` by a maintainer → 403;
    - on a shared deck → 422 `surveys-public-communal-only`;
    - the owner on a communal deck → OK, plus a `deck.survey_visitors` event.
  - **Visibility**:
    - with deck and survey flags on, the survey appears on every T015 surface (including a `/s/` redirect to its public page);
    - with the survey flag off, the deck flag off, a non-public category or a non-public deck, it is absent from each;
    - turning the deck flag back on shows the same surveys.
  - **Public shape**: counts only once visible to every member; never Other texts, usernames or `mine`.
  - **Purge** (D525): a response to a visitor-visible survey calls `purgeDeck`.
- [X] T060 [P] [US5] [unit] `toPublicItem` survey shape in apps/api/src/services/public-dtos.test.ts and the `render-item` survey case in apps/api/src/public/render-item.test.ts: answers list, open or closed with the absolute deadline, bars only with results, "Join the deck to take part", and no form
- [X] T061 [P] [US5] [unit] `SurveysPublicSwitch` in apps/web/src/deck-admin/SurveysPublicSwitch.test.tsx: communal decks only, disabled for non-owners and offline
- [ ] T062 [US5] [e2e:full] Add to e2e/tests/full/surveys.spec.ts (visitor journey): the owner turns on the deck switch, a maintainer creates a survey with Show to visitors, and an anonymous context sees it on `/p/{slug}` with no form

### Implementation for User Story 5

- [X] T063 [US5] Deck flag API:
  - `surveysPublic` in `decks.service.update` (owner-only, as `autoPublishShares`; non-communal → 422 `surveys-public-communal-only`) in apps/api/src/services/decks.service.ts;
  - `surveysPublic` in `deckPatchSchema` (packages/shared/src/schemas/deck.ts);
  - a `deck.survey_visitors` decision event (`changed` from → to; `refused` with `not_owner` or `not_communal`) in apps/api/src/services/decks.events.ts.
- [X] T064 [US5] `PublicItem.survey` (counts only, `surveyResultsVisible` with `canManage = false`) and `surveyPublicPayload` in apps/api/src/services/public-dtos.ts and public-deck.service.ts. Then `pnpm api:openapi`
- [X] T065 [US5] In `respond`, call `purgeDeck(deckId)` after commit when the survey is visitor-visible (deck flag + survey flag + public deck), in apps/api/src/services/surveys.service.ts
- [X] T066 [US5] `SurveysPublicSwitch` in apps/web/src/deck-admin/SurveysPublicSwitch.tsx, mounted in DeckSection.tsx for communal decks:
  - copies `AutoPublishSwitch`;
  - the help line is "Each survey still chooses whether visitors see it";
  - saves through `useUpdateDeck`.

  Screenshots: phone 412 px + desktop 1280 px, light + dark, compared with `AutoPublishSwitch`.
- [X] T067 [US5] Show the "Show to visitors" checkbox in `SurveyFields` only when `deck.surveysPublic` (set up in T032; check it reads the deck DTO field)
- [ ] T068 [US5] Full `survey` case in apps/api/src/public/render-item.ts, with styles in apps/api/src/public/styles.ts. It copies `renderEvent`: answers as a `ul`, the open or closed line with the absolute deadline, bars and numbers when results are present, and "Join the deck to take part". Screenshots of `/p/{slug}/i/{id}`: phone 412 px + desktop 1280 px, light + dark, compared with a public event page

---

## Phase 8: User Story 6 - Share a poll and get a survey proposal (P3) — PR4

**Goal**: a maintainer's share of a poll becomes a held survey proposal; everyone else gets today's
card.

**Independent Test**: share text holding a clear question and 2–10 answers as a maintainer; a
proposed survey appears in review. The same share by an editor becomes a text card.

### Tests for User Story 6

- [X] T069 [P] [US6] [unit] Ingestion unit tests (FR-028, FR-029, FR-030, FR-031):
  - **Validation** (apps/api/src/ai/extract-validate.test.ts):
    - a survey kept only with `ValidateContext.survey.allowed`;
    - fallback reasons `not_allowed`, `answers_count`, `answers_invalid` and `personal_deck`;
    - a past deadline or one beyond the max is dropped.
  - **Dedup** (apps/api/src/ingest/dedup-verdict.test.ts): the same question and answer set matches a survey; non-surveys never match surveys.
  - **Auto-publish** (apps/api/src/ingest/auto-publish.test.ts): a survey is held as `held_survey`.
  - **Held line** (apps/web/src/review/held-line.test.ts): `held_survey` copy.
- [X] T070 [P] [US6] [int] apps/api/test/ingest-surveys.int.test.ts, using the fake extractor:
  - a maintainer share → a proposed survey with no deadline, plus `ingest.survey_extract` `survey_proposed`;
  - an editor share and a personal-deck share → a text proposal (`survey_fallback`);
  - a stated future deadline is kept;
  - `held_survey` is recorded;
  - the duplicate flag works;
  - publishing without a deadline → 422 `survey-deadline-required`, and with a passed deadline → 422 `survey-deadline-past` (`POST /review/{id}/publish`, and per-item in publish-many);
  - a merge with a survey → 409 `survey-merge`.
- [X] T071 [US6] [e2e:full] Add to e2e/tests/full/surveys.spec.ts (review journey): a proposed survey created through an API fixture; Publish shows the deadline error until a deadline is set, then publishes

### Implementation for User Story 6

- [X] T072 [US6] `surveys.assertPublishable(item, now)`:
  - called from apps/api/src/review/publish-proposal.ts (`createPublishProposal`) and from the proposed → published PATCH in items.service;
  - refuses with `survey-deadline-required` or `survey-deadline-past`, logged as `survey.write`;
  - merge refusal → 409 `survey-merge` in apps/api/src/services/review.service.ts.
- [X] T073 [US6] Extraction for surveys:
  - the `survey` variant of `propose_card` (`{ question, answers[], multi?, deadline? }`) in apps/api/src/ai/extract-prompt.ts;
  - validation, fallback and the deadline drop with `ValidateContext.survey.allowed` in apps/api/src/ai/extract-validate.ts;
  - a fake-extractor case in apps/api/src/ai/fake-extractor.ts;
  - the `ingest.survey_extract` logger in apps/api/src/ingest/survey-extract.ts.
- [X] T074 [US6] Pass `survey: { allowed: can(role, 'survey.manage') && deck.kind !== 'personal' }` at all three `validateProposal` calls in apps/api/src/jobs/ingest.ts and apps/api/src/ingest/preview-fallback.ts
- [X] T075 [P] [US6] Survey-only dedup:
  - the key is question plus answer set, normalised, in packages/shared/src/surveys/dedup-key.ts with a unit test;
  - candidates in apps/api/src/repositories/dedup.repo.ts;
  - the verdict in apps/api/src/ingest/dedup-verdict.ts and run-dedup.ts.
- [X] T076 [P] [US6] Auto-publish and review copy:
  - `held_survey` in apps/api/src/ingest/auto-publish.ts (the `HELD_REASON` copy is already in from T016);
  - the share result line "Proposed survey" in apps/web/src/shares/share-state.ts;
  - the review queue renders the proposal through `SurveyCard` (preview) and `SurveyFields`.

  Screenshots of the review card: phone 412 px + desktop 1280 px, light + dark, compared with an event proposal.

---

## Phase 9: Close-out

- [X] T077 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:unit && pnpm test:int` plus `pnpm build:web && pnpm budget` (initial bundle ≤ 150 KB gzip; `SurveyFields` and `SurveyCard` stay in lazy chunks)
- [ ] T078 e2e: `@smoke` passes in CI; the `@full` surveys spec passes with `pnpm test:e2e --grep @full`
- [X] T079 [P] docs/design/surveys.md (new): detail, a runbook for the `SURVEY_*` limits and the decision events, and the "Deviations" list from implementation-notes.md
- [X] T080 [P] docs/adr.md: ADR-090 (responses table and locking, answering route). docs/architecture.md: one line and an index row, staying under 250 lines
- [X] T081 [P] CLAUDE.md: a short ground-rule line for surveys (`survey.manage`, responses only through `surveys.respond`, visitor rule in `itemRevealedWhere`/`shareMode`)
- [ ] T082 PLAN.md: tick the 056 line once deployed
- [ ] T083 Run the quickstart.md manual scenarios 1–8 (SC-001 and SC-002 are timed by hand)
- [ ] T084 `/speckit-converge` until Converged, then `/ponytail:ponytail-review`

---

## Dependencies & Execution Order

- **Phase 1** blocks everything. T014–T016 ship in PR1, so surveys are never public before the flags exist.
- **PR1** = Phase 1 + the API tasks of US1, US2, US3 and US3a (T017–T020, T024–T029, T033, T036–T039, T042, T045–T046, T049, T052).
- **PR2** = the web tasks of US1, US2, US3 and US3a, all of US4, the smoke spec and the first `@full` journeys (T021–T023, T030–T032, T034–T035, T040–T041, T043–T044, T047–T048, T050–T051, T053–T058). T044 creates e2e/tests/full/surveys.spec.ts; T051, T056, T062 and T071 add to it.
- **PR3** = US5 (T059–T068). It depends on US2 (`respond` for the purge) and on T032 (the fields).
- **PR4** = US6 (T069–T076). It depends on US1 and on T032/T040 for review rendering.
- **Close-out** (T077–T084) runs with the last PR shipped.

### Within each story

Tests first (failing) → schema → repository → service → route → `api:openapi` → web.

## Parallel opportunities

- **Phase 1**: T002/T003, T007/T010/T011 (T008 and T009 both edit packages/shared/package.json, so they run in sequence), then T012/T015/T016.
- **Tests**: each story's test tasks touch different files, except those sharing apps/api/test/surveys.int.test.ts (T017–T019, T033, T042, T049) and apps/web/src/surveys/SurveyCard.test.tsx (T034, T043, T050), which run in sequence.
- **API files**: T027/T028 (diff-fields, payload-text); T075/T076 (dedup, auto-publish).
- **Across stories**: US4 (picker only) can be built alongside US2 and US3 web work once T030 is in.

## Implementation strategy

- **MVP** = Phase 1 + US1 + US2 (create and answer). US3 completes the P1 set, and PR2 makes them usable in the app.
- **Later PRs**: PR3 opens surveys to visitors, and PR4 turns shared polls into proposals.
- Each PR leaves main deployable.

---

## Phase 10: Convergence

- [ ] T085 Add a unit test for the fake extractor's `Poll: question? a / b / c` case in apps/api/src/ai/fake-extractor.ts (a derived survey, and a share without that prefix stays text), since the int tests use a scripted extractor and leave this branch uncovered per FR-028 (partial)
