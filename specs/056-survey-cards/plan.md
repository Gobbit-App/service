# Implementation Plan: Survey cards

**Branch**: `056-survey-cards` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § new card types

**Input**: Feature specification from `specs/056-survey-cards/spec.md`

## Summary

Add a `survey` card type for shared and communal decks.

- **Card content**:
  - the question is the card title and the description is the body;
  - the payload holds 2–10 answers and the settings (choice mode, Allow Other, deadline or No
    deadline, open or closed results, anonymous, show to visitors).
- **Responses**: each response is a row in a new `survey_responses` table. A unique key per item and
  member makes "answer once" a database rule. The item row lock keeps responses and edits in order.
- **Who can do what**: a new `survey.manage` permission limits every survey write to owners and
  maintainers. Readers answer through `POST /items/{id}/survey-response`.
- **Results**: they are computed at read time from one shared rule, so nothing runs at the deadline.
  - Counts ride on the item DTO.
  - Other texts and usernames come from one gated route.
- **Visitors**: a communal-only deck flag plus a per-survey flag decide what visitors see, through
  the existing anonymous predicate `itemRevealedWhere(null)`.
- **Ingestion**: maintainers can share a poll and get a held survey proposal.

## Starting point

- **Main**: `cc87dd6` (054 Hebrew chrome tasks). The latest migration is
  `0031_membership_welcome`; 055 (#197, open) adds none. The latest ADR in `docs/adr.md` is ADR-086;
  054 holds ADR-087 and 055 holds ADR-088.
- **Patterns**: events (042, ADR-076) for a card type with a side table, a per-type `checkPayload`,
  a DTO state callback, a public allow-list, a search arm, ingestion, dedup and an auto-publish
  hold; reminders (037, ADR-070) for keeping a type off public surfaces through `itemRevealedWhere`.
- **Code to read first**:
  - **Shared and DB**:
    - `packages/shared/src/enums.ts`, `schemas/payloads.ts`, `schemas/item.ts`, `schemas/deck.ts`;
    - `authz/can.ts`, `events/constants.ts`, `card-cover/index.ts`;
    - `packages/db/src/schema/{items,decks}.ts`, `migrations/0022_events.sql`, `0025_media_cards.sql`
      (latest `item_search_text`).
  - **API services**:
    - `apps/api/src/services/items.service.ts` (create `:529`, update `:617–658`, remove `:739`);
    - `event-cards.service.ts`, `event-cards.events.ts`, `item-dtos.ts`, `lib/mappers.ts`;
    - `public-dtos.ts`, `public-deck.service.ts`, `decks.service.ts:133`.
  - **API access, public pages and AI**:
    - `access/visibility.ts:40`;
    - `public/render-item.ts`, `public/page-cache.ts`;
    - `events/diff-fields.ts`, `ai/payload-text.ts`.
  - **API ingestion and review**:
    - `ai/extract-prompt.ts`, `ai/extract-validate.ts`, `ingest/dedup-verdict.ts`,
      `ingest/run-dedup.ts`, `ingest/auto-publish.ts`;
    - `jobs/ingest.ts` (`:206`, `:340`, `:395–427`), `ingest/preview-fallback.ts`;
    - `review/publish-proposal.ts`, `review.service.ts`.
  - **Web editor**:
    - `apps/web/src/editor/composer/{TypeTiles,TypeChooser,TypeControl}.tsx`, `type-tiles.ts`,
      `composer-sections.ts`;
    - `creatable-types.ts`, `pick-start-type.ts`, `fields/{registry,CalcFields,EventFields,ReminderFields}.tsx`,
      `validate.ts`, `event-draft.ts`.
  - **Web cards and settings**:
    - `cards/{CardBody,CardActionBar}.tsx`, `event-cards/use-event-mute-toggle.ts`,
      `reminders/{use-dismiss.ts,DismissDialog.tsx}`, `lib/use-minute-clock.ts`;
    - `deck-admin/{DeckSection,AutoPublishSwitch}.tsx`.
  - **e2e**: `e2e/fixtures/identity.ts` (`member(deck, role)`).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), pg-boss (worker), React + Vite + TanStack Router/Query (web). No new dependency.

**Storage**: PostgreSQL 17. One new table (`survey_responses`), one deck column (`surveys_public`), two item CHECKs, two widened CHECKs and a new `item_search_text` arm (see [data-model.md](data-model.md)).

**Testing**: Vitest (unit, and integration with Testcontainers), Playwright `@smoke` / `@full`

**E2E tier**: smoke + full.

- **Smoke**: a maintainer creates a survey and a reader answers it (`e2e/tests/smoke/editor.spec.ts`).
  It is the critical journey of a new card type and the first write a reader gets (constitution V).
- **Full** (`e2e/tests/full/surveys.spec.ts`), the variants:
  - the editor's disabled tile;
  - closed results and reveal;
  - a named survey and the no-username block;
  - visitor pages;
  - reviewing a proposed survey, created through an API fixture because e2e has no model.

**UI reference**:

- **Composer**:
  - the Survey tile, disabled for editors, copies the Media tile when images are off
    (`TypeTiles.tsx:56–87`), plus `data-tip`/`data-tip-tap` (`styles.css:613–690`);
  - answer rows → `CalcFields` rows (move, remove, "Add field");
  - the deadline → `EventFields` Starts (`datetime-local` with a zone hint);
  - the checkboxes → `label.card-editor__choice` as in `EventFields`;
  - the Results radios → the `ReminderFields` "Who can dismiss" fieldset.
- **Card**:
  - the card status line → `.event-status`;
  - the named notice → `.reminder-status--warning` in bold;
  - result bars → the `.browse-top__progress` track and fill (`browse.css:57–72`);
  - the answer form uses the same radio and checkbox fieldset pattern as the editor.
- **Actions and settings**:
  - "Show results now" → a `CardActionBar` action plus a `DismissDialog`-style confirm;
  - the deck switch → `AutoPublishSwitch`;
  - the public survey block → `renderEvent` in `render-item.ts`.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome (and iOS Safari).

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages.

**Performance Goals**:

- Survey state for a page of items costs one grouped query (`statesFor`).
- The results detail is one query per opened card.
- The visitor predicate's correlated `EXISTS` hits the `decks` primary key.

**Constraints**:

- The body is ≤ 2000 code points and the payload ≤ 8192 bytes (10 × 100 code points of answers
  fits easily).
- Web initial bundle ≤ 150 KB gzip: `SurveyFields` and `SurveyCard` are lazy chunks, and
  `@gobbit/shared/survey-rules` is a zod-free subpath.
- AI keys are optional: without them, shares never become surveys.
- Same origin.

**Scale/Scope**: family and community decks, with a handful of surveys each and up to a few hundred
respondents per survey (D523).

## Constitution Check

*Pre-design gate: passed. Re-checked after Phase 1 (data model, contracts): passed, no violations.*

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | `surveys.service` holds `checkPayload`, `assertPublishable`, `respond` and `resultsDetail`, and is called from `items.service`, `publish-proposal` and the new routes. SQL lives only in `surveys.repo`, `items.repo` and `decks.repo`. Routes parse the survey-response and survey-results bodies. Access goes through `authorize()`/`can()` (`survey.manage`, `item.read`) and `visibleCategoriesWhere()` |
| II. One source of truth for contracts | `surveyPayloadSchema`, the response body, `Item.survey`, `PublicItem.survey` and the results-detail DTO live in `@gobbit/shared/surveys`. `surveyResultsVisible` is in the zod-free `survey-rules` subpath, shared by the API and web. Run `pnpm api:openapi` |
| III. Invariants live in the database | UNIQUE `(item_id, user_id)` enforces answer-once. CHECKs cover the payload shape, deadline XOR No deadline once published, No deadline ⇒ open, Other length, a non-empty response, the index range, and `surveys_public` ⇒ communal. Cascades handle prune. There is a hand-written down file with a guard and a round-trip test |
| IV. Private by default | Visitors see surveys only through `itemRevealedWhere(null)` with the deck `EXISTS` (one predicate for every public surface). `toPublicItem` uses a counts-only allow-list. Results are hidden until `surveyResultsVisible`. Other texts and usernames come only from the gated detail route, ordered by text. Usernames only, never email or profile name. Responses are never in search, Ask, the activity log or decision events |
| V. Tests at the right tier | Pure rules are unit tested; DB, locks, races and visibility are integration tested; e2e is smoke (create + answer) and full (variants). See the traceability table below |
| VI. Lean, offline-first web | Lazy editor and card chunks, and a zod-free rules subpath. Counts come from the persisted query cache, so they read offline. Answering and reveal are disabled offline with `OFFLINE_REASON`; picks stay on screen. The minute clock invalidates once at the deadline |
| VII. Simple, optional, deployable | No new dependency, service or job. The five `SURVEY_*` env vars are optional with defaults (a CHANGELOG entry, not **Action required**) |
| VIII. Accountable by default | Decision events `survey.response`, `survey.write`, `survey.reveal`, `deck.survey_visitors` and `ingest.survey_extract`, plus the `ingest_jobs.auto_publish = held_survey` audit and `item_events` for survey changes (Accountability table below). Ids only; no choice or Other text in any event. Limits are env-tunable |
| IX. Reuse before writing | Reused: the items routes and lifecycle, `checkPayload`/DTO-callback/public-allow-list seams, `itemRevealedWhere`, `purgeDeck`, `diffFields`, `member-summaries` (username only), `useMinuteClock`, `OFFLINE_REASON`, tooltip `data-tip`, `CalcFields` rows, the `AutoPublishSwitch` and `DismissDialog` patterns, the extraction, dedup and auto-publish seams. New only where nothing fits: the responses table, `survey.manage` and two routes. Pruned list in [research.md](research.md#pruned-in-planning-constitution-ix) |
| X. One UI system | The UI reference line names a sibling for every control. Tokens and `ui/` primitives only; one new icon (`survey`) in `ui/icons`. No new breakpoint, colour or layout pattern. Phone and desktop screenshots, light and dark, per UI task |

## Decisions this plan pins down

Full reasoning is in [research.md](research.md).

| ID | Decision | ADR? |
|----|----------|------|
| D518 | Flat payload; answers are plain strings; a response stores answer indexes (stable because answers lock after the first response) | no |
| D519 | `survey_responses`: one row per item × user (UNIQUE), FK to `users` with `set null`, cascade from items; the response takes `FOR SHARE` and edits take `FOR UPDATE` on the item row | yes → ADR-089 |
| D520 | `survey.manage` (owner, maintainer) gates create, update, archive, restore, delete and undelete. Personal decks are refused, and so are type change and merge. Answering uses `item.read` | no |
| D521 | `surveys.checkPayload` with env limits. The deadline is checked only when it changes. Locks after the first response. DB CHECKs: shape, published ⇒ deadline XOR No deadline, No deadline ⇒ open. Publishing a proposal needs a deadline that hasn't passed | no |
| D522 | `surveyResultsVisible` = can manage, or open results, or deadline passed. A reveal is `resultsOpen` false → true through PATCH. There is no `revealed_at` and no sweep | no |
| D523 | Counts on `Item.survey` (null while hidden); Other texts and usernames only from `GET /items/{id}/survey-results`, ordered by text | no |
| D524 | `POST /items/{id}/survey-response`: 201 with the Item; 409 closed, answered or not published; 422 username or invalid. Not optimistic | yes → ADR-089 |
| D525 | `decks.surveys_public` (communal only, owner-only); `itemRevealedWhere(null)` gets the deck `EXISTS`, and `shareMode()` the same rule; counts-only `PublicItem.survey`; purge on response; up to 5 min of public-page staleness at the deadline is accepted | no |
| D526 | `item_search_text` survey arm = answers; `payloadText` lists answers; responses are never indexed | no |
| D527 | Activity-log groups `answers`, `choices`, `anonymous`, `deadline`, `results`, `visitors`. Responses aren't logged. The deck flag is a decision event only | no |
| D528 | Web: picker gate (kind + role) copying the Media tile, lazy `SurveyFields`/`SurveyCard`, invalidation at the deadline, inert in preview | no |
| D529 | Ingestion: `propose_card` survey only when the sharer has `survey.manage` in a non-personal deck; text fallback; survey-only dedup on question + answer set; `held_survey`; five `SURVEY_*` limits | no |

D530 is held for implementation.

## Project Structure

### Documentation (this feature)

```text
specs/056-survey-cards/
├── spec.md · plan.md · research.md · data-model.md · quickstart.md
├── contracts/api.md · contracts/web-ui.md
├── checklists/requirements.md
├── tasks.md                 # /speckit-tasks
└── implementation-notes.md  # /speckit-implement
```

### Source Code (repository root)

```text
packages/db/
├── src/schema/common.ts               # item_type + survey (via itemTypes)
├── src/schema/items.ts                # survey payload + deadline CHECKs, cover CHECK + survey
├── src/schema/decks.ts                # surveys_public + CHECK
├── src/schema/survey-responses.ts     # new
├── migrations/0032_surveys.sql        # generated + hand-added CHECKs, item_search_text, auto_publish CHECK
└── migrations/down/0032_surveys.down.sql

packages/shared/src/
├── enums.ts                           # itemTypes + survey
├── surveys/                           # new: schema, constants (limits), public-payload, dedup key (+ tests)
├── survey-rules/                      # new zod-free subpath: surveyResultsVisible, surveyOpen (+ tests)
├── schemas/payloads.ts, item.ts, deck.ts  # payloadSchemas.survey, Item.survey, PublicItem.survey, surveysPublic
├── authz/can.ts                       # survey.manage
├── events/constants.ts                # itemEventFields + survey groups
├── card-cover/index.ts                # coverItemTypes + survey
└── ingest/constants.ts, schemas/ingest.ts  # held_survey

apps/api/src/
├── services/surveys.service.ts        # new: checkPayload, assertPublishable, respond, resultsDetail
├── services/surveys.events.ts         # new: survey.response, survey.write, survey.reveal decision catalogue
├── repositories/surveys.repo.ts       # new: insert under lock, statesFor, resultsDetail, hasResponses
├── routes/items.ts                    # POST /items/{id}/survey-response, GET /items/{id}/survey-results
├── services/items.service.ts          # survey.manage gate, checkPayload wiring, publish check, merge refusal
├── services/item-dtos.ts, lib/mappers.ts  # surveyStates → Item.survey
├── services/decks.service.ts, lib/mappers.ts  # surveysPublic (owner, communal) + deck.survey_visitors
├── access/visibility.ts               # itemRevealedWhere(null) survey clause
├── share/mode.ts, share/share.service.ts  # shareMode survey rule (deck kind, surveysPublic, showToVisitors)
├── services/public-dtos.ts, public-deck.service.ts  # PublicItem.survey (counts only)
├── public/render-item.ts, public/styles.ts  # survey case
├── events/diff-fields.ts              # SURVEY_FIELD_GROUPS
├── ai/payload-text.ts                 # survey answers
├── ai/extract-prompt.ts, extract-validate.ts, fake-extractor.ts  # survey type + fallback
├── ingest/survey-extract.ts           # new: ingest.survey_extract logger
├── ingest/dedup-verdict.ts, run-dedup.ts, repositories/dedup.repo.ts  # survey-only candidates
├── ingest/auto-publish.ts             # held_survey
├── review/publish-proposal.ts, services/review.service.ts  # assertPublishable, merge refusal
├── jobs/ingest.ts, ingest/preview-fallback.ts  # survey context at the three validateProposal calls
└── env.ts                             # SURVEY_* limits
apps/api/test/                         # surveys.int.test.ts, surveys-public.int.test.ts, ingest-surveys.int.test.ts, migration round trip

apps/web/src/
├── editor/creatable-types.ts, pick-start-type.ts, use-start-screen.ts
├── editor/composer/TypeTiles.tsx, TypeChooser.tsx, TypeControl.tsx, type-tiles.ts, composer-sections.ts
├── editor/fields/SurveyFields.tsx     # new (lazy) + fields/registry.ts
├── editor/survey-draft.ts             # new: draft ↔ payload, checkSurvey (+ validate.ts switch)
├── surveys/SurveyCard.tsx, surveys.css  # new (lazy, via cards/CardBody.tsx)
├── surveys/use-survey-response.ts, api/survey-results.ts  # new
├── cards/CardActionBar.tsx            # Show results now + confirm dialog
├── deck-admin/DeckSection.tsx, SurveysPublicSwitch.tsx  # new switch (AutoPublishSwitch sibling)
├── routes/d.$slug.new.tsx             # pass role + deck kind to the picker
└── ui/icons                           # survey

e2e/tests/smoke/editor.spec.ts         # + create survey → reader answers
e2e/tests/full/surveys.spec.ts         # new
docs/design/surveys.md (new), docs/adr.md (ADR-089), docs/architecture.md (one line + index row)
README.md env table, infra Compose x-api-env, CHANGELOG.md
```

**Structure Decision**:

- Pure rules live in `@gobbit/shared` (`surveys/` with Zod, and the zod-free `survey-rules/`), so
  the API, the public pages and the web decide visibility the same way.
- The API gets one service and repository pair plus two routes on the items router.
- The web gets one lazy editor chunk, one lazy card chunk and a deck switch.
- `surveys/` is named apart from the existing `events/`, which is the activity log.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001 shared and communal only; question required | service | `surveys.int.test.ts` (int) |
| FR-006, SC-003 every rule enforced by the server, whatever the client | service + DB CHECKs | `surveys.int.test.ts` (int, every rule through the API with no web) |
| FR-002 2–10 answers, 1–100, unique ignoring case | Zod + service limits + DB CHECK | `surveys/schema.test.ts` (unit); `surveys.int.test.ts` (int) |
| FR-003 single/multi, Other 1–200 | Zod; response CHECK | `surveys/schema.test.ts` (unit); `surveys.int.test.ts` (int) |
| FR-004 deadline XOR No deadline once published; future, ≤ 1 year; checked when changed | service + `items_survey_deadline_chk` | `surveys.int.test.ts` (int, incl. a direct SQL publish refused by the CHECK) |
| FR-005 No deadline ⇒ open results | Zod + `items_survey_payload_chk` | `surveys/schema.test.ts` (unit); `surveys.int.test.ts` (int) |
| FR-005a anonymous by default | Zod default | `surveys/schema.test.ts` (unit) |
| FR-007 no type change to or from survey | service | `surveys.int.test.ts` (int) |
| FR-008 editors refused on create, update, archive, restore, delete, undelete | `survey.manage` | `can.test.ts` (unit); `surveys.int.test.ts` (int, every route) |
| FR-009 picker: disabled tile + reason, personal decks hide it, deep link guard | `TypeTiles`, `pick-start-type` | `TypeTiles.test.tsx`, `pick-start-type.test.ts` (unit); `surveys.spec.ts` (full) |
| FR-010/013 readers answer; not published, closed or hidden refused | `surveys.service.respond` | `surveys.int.test.ts` (int) |
| FR-011 once, including two at the same time | UNIQUE + row lock | `surveys.int.test.ts` (int, parallel submits → one 201, one 409) |
| FR-012 response shape | service + response CHECKs | `surveys.int.test.ts` (int) |
| FR-014 own response on every device | `Item.survey.mine` | `surveys.int.test.ts` (int); `SurveyCard.test.tsx` (unit) |
| FR-015 offline: disabled, picks kept | `SurveyCard` | `SurveyCard.test.tsx` (unit) |
| FR-016 locks after the first response; a concurrent edit and response serialise | service under `FOR UPDATE`/`FOR SHARE` | `surveys.int.test.ts` (int, incl. an edit racing a response) |
| FR-017/018 results content and visibility | `surveyResultsVisible`, `statesFor` | `survey-rules.test.ts` (unit); `surveys.int.test.ts` (int, reader / maintainer / creator demoted / deadline passed) |
| FR-019 reveal is admin-only and one-way | service | `surveys.int.test.ts` (int) |
| FR-020 anonymous: no identity, Other texts by text order | `resultsDetail` | `surveys.int.test.ts` (int) |
| FR-020a/b named notice; usernames only; no-username refused | service, `resultsDetail`, `SurveyCard` | `surveys.int.test.ts` (int); `SurveyCard.test.tsx` (unit); `surveys.spec.ts` (full) |
| FR-021 no results before visible on any surface (DTO, list, search, public) | `statesFor`, detail route 403, public shape | `surveys.int.test.ts`, `surveys-public.int.test.ts` (int) |
| FR-022 deck flag: communal only, owner only | service + `decks_surveys_public_chk` | `surveys-public.int.test.ts` (int) |
| FR-023/024, SC-006 visitor visibility on list, permalink, public API, search, sitemap, counts and `/s/` previews | `itemRevealedWhere(null)`, `shareMode()` | `surveys-public.int.test.ts` (int, one case per caller, incl. a public shared deck); `mode.test.ts` (unit) |
| FR-025 visitor shape: counts only, no Other texts or usernames, no answering | `toPublicItem`, `render-item.ts` | `public-dtos.test.ts` (unit); `surveys-public.int.test.ts` (int) |
| D525 page purge after a response to a visitor-visible survey | `respond` → `purgeDeck` | `surveys-public.int.test.ts` (int) |
| FR-026/027 answers searchable; responses never in search, Ask or the log | `item_search_text`, `payloadText` | `surveys.int.test.ts` (int); `payload-text.test.ts` (unit) |
| FR-028–031 ingestion gate, fallback, deadline drop, hold, dedup | `extract-validate`, `auto-publish`, `dedup-verdict`, `assertPublishable` | `extract-validate.test.ts`, `dedup-verdict.test.ts`, `auto-publish.test.ts` (unit); `ingest-surveys.int.test.ts` (int) |
| FR-033 activity log names survey groups; responses absent | `diffFields` | `diff-fields.test.ts` (unit); `surveys.int.test.ts` (int) |
| FR-032 bulk import unchanged | `importCardTypes` is its own list (text, link, media), not `itemTypes` | none needed: no code changes |
| FR-035 limits are env-tunable with defaults | `env.ts` `cappedInt`/`positiveInt` | `env.test.ts` (unit); `surveys.int.test.ts` (int, one lowered limit) |
| SC-004 / SC-005 no early results; no identity on anonymous surveys | FR-017–021 rows | covered by those rows |
| SC-007 the reason is reachable by mouse, touch, keyboard and screen reader | `TypeTiles` | `TypeTiles.test.tsx` (unit, `aria-describedby`); `surveys.spec.ts` (full) |
| SC-001 / SC-002 create in under a minute; answer in 2 taps | web | quickstart manual 1 and 3 (time and tap budgets aren't automated) |
| Prune removes responses; undelete keeps them | FK cascade | `surveys.int.test.ts` (int) |
| Down file refuses while surveys exist; round trip | migration | `migrations.int.test.ts` (int) |
| Maintainer creates a survey → reader answers | web + API | `e2e/tests/smoke/editor.spec.ts` (smoke) |
| Editor tile, closed + reveal, named + no username, visitor page, review a proposal | web + API | `e2e/tests/full/surveys.spec.ts` (full) |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| Response accepted or refused | `survey.response` log (new, `surveys.events.ts`) | `accepted`; `refused` · `closed`, `already_answered`, `not_published`, `username_required`, `invalid` | requestId, itemId, deckId, actorId | info | aggregate by reason | `already_answered` > 20/h (a client double-submitting) | `surveys.int.test.ts` |
| Response to a hidden card | existing 404 path (no event: the no-enumeration answer is shared with every hidden card) | — | — | — | — | — | `surveys.int.test.ts` |
| Survey write refused | `survey.write` log (new) | `refused` · `role`, `personal_deck`, `locked_field`, `deadline_past`, `deadline_too_far`, `deadline_required`, `merge` | requestId, itemId?, deckId, actorId | info / warn on `role` | aggregate; a `role` spike means the UI offered the type wrongly | `role` > 10/h | `surveys.int.test.ts` |
| Survey created or edited | `item_events` (existing, field groups D527) | `created`, `updated`, `archived`, `restored`, `deleted`, … | itemId, actorId | audit | deck activity log | none | `surveys.int.test.ts` |
| Results revealed early | `survey.reveal` log (new) + `item_events` (`changes ∋ results`) | `revealed` | requestId, itemId, actorId | info | instance | none | `surveys.int.test.ts` |
| Survey flag for visitors changed | `item_events` (`changes ∋ visitors`) | `updated` | itemId, actorId | audit | deck activity log | none | `surveys-public.int.test.ts` |
| Deck flag for visitors changed | `deck.survey_visitors` log (new, in the decks decision catalogue) | `changed` (from, to); `refused` · `not_owner`, `not_communal` | requestId, deckId, actorId | info | instance | none | `surveys-public.int.test.ts` |
| Share proposed as a survey, or fallen back | `ingest.survey_extract` log (new) + `ingest_jobs.extraction` | `survey_proposed` (`deadline: kept/dropped/none`); `survey_fallback` · `not_allowed`, `answers_count`, `answers_invalid`, `personal_deck` | jobId, deckId, userId, itemId | info | aggregate; fallback share by reason | none (expected) | `ingest-surveys.int.test.ts` |
| Survey proposal held from auto-publish | `ingest_jobs.auto_publish` (audit) + the existing auto-publish log | `held_survey` | jobId, itemId, userId | info | aggregate | none (expected) | `auto-publish.test.ts`, `ingest-surveys.int.test.ts` |
| Publishing a proposal refused for its deadline | `survey.write` log | `refused` · `deadline_required`, `deadline_past` | requestId, itemId, actorId | info | aggregate | none | `surveys.int.test.ts` |
| Survey proposal flagged as a duplicate | `ingest_jobs.dedup` (existing) | `possible_duplicate` (survey key) | jobId, itemId, matchId | info | instance | none | `ingest-surveys.int.test.ts` |
| Results detail refused while hidden | 403 `survey-results-hidden`, no event: the web asks only when results show, so a refusal means a stale or hand-made request and decides nothing about the person | — | — | — | — | — | `surveys.int.test.ts` |
| Results open at the deadline | none: a time rule computed at read, not a decision (spec FR-034) | — | — | — | — | — | `survey-rules.test.ts` |

No event carries a choice, an Other text or a username.

**Operator controls**: all five are optional and read in `apps/api/src/env.ts`. The defaults are in
`@gobbit/shared/surveys` constants. A runbook entry goes in `docs/design/surveys.md`.

| Variable | Default | Notes |
|----------|---------|-------|
| `SURVEY_ANSWERS_MAX` | 10 | capped at 10 |
| `SURVEY_ANSWERS_MIN` | 2 | |
| `SURVEY_ANSWER_MAX` | 100 | capped at 100 |
| `SURVEY_OTHER_MAX` | 200 | capped at 200 |
| `SURVEY_DEADLINE_MAX_DAYS` | 365 | |

## Rollout

The work ships as small PRs, one per stream. Each leaves main deployable.

1. **PR 1 (backend type)**:
   - the whole migration `0032` (including `surveys_public` and the `held_survey` CHECK);
   - the shared schema and rules, and `survey.manage`;
   - `checkPayload` and the locks;
   - responses, the results routes and DTO state;
   - search, Ask and activity-log groups;
   - the publish check;
   - the visitor rule in `itemRevealedWhere(null)` and `shareMode()`, with its per-caller int tests.
     `surveys_public` defaults to false, so surveys stay off every public surface from the first
     deploy;
   - the minimal web entries that the `itemTypes`-keyed maps and exhaustive switches need to
     typecheck, including `render-item.ts`. Survey stays out of `CREATABLE_TYPES`.

   Smoke can't create a survey through the UI yet, so the smoke spec ships in PR 2.
2. **PR 2 (web)**:
   - the picker gate, `SurveyFields`, `SurveyCard`, answering and reveal;
   - the smoke spec;
   - the full-spec parts for the editor, results and named surveys.
3. **PR 3 (visitors on)**:
   - the `surveysPublic` PATCH and the deck switch;
   - `PublicItem.survey` and the public HTML;
   - the purge on response;
   - the full-spec visitor journey.
4. **PR 4 (ingestion)**:
   - `propose_card` survey, validation, fallback, dedup and `held_survey`;
   - review rendering;
   - the full-spec review journey.

Other details:

- **Migrations**: `0032_surveys`. It is reversible while no survey rows exist, and the `item_type`
  value stays. No backfill (`surveys_public` defaults to false).
- **Env / config**:
  - add the five optional `SURVEY_*` vars to the README env table and Compose `x-api-env`;
  - add a `CHANGELOG.md` entry, not **Action required**.
- **API client**: `pnpm api:openapi` in PRs 1, 3 and 4.
- **Deploy order / flags**: the normal CI → Dokploy flow. If PR 1 deploys before PR 2, surveys exist
  only through the API. Older web builds render an unknown type through `CardBody`'s `Invalid`
  fallback.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| An edit and a response race, so a lock is bypassed or an index points at a changed answer | M / H | Item row lock on both paths (D519), plus an int test that races them |
| A public surface misses the survey rule and leaks a survey or its counts | L / H | One predicate (`itemRevealedWhere`), one case per caller in `surveys-public.int.test.ts`, and the counts-only allow-list |
| Results leak before they are visible (list DTO, search, cache) | L / H | `results`/`total` are null while hidden, the detail route answers 403, and an int test per surface (SC-004) |
| A named survey's usernames reach the wrong reader | L / M | Usernames only from the gated route, only when `anonymous = false`, and never in events |
| Editors see the type offered and are surprised by a 403 | L / L | The disabled tile and deep-link guard, plus a `survey.write` `role` alert |
| `itemTypes`-keyed `Record` maps in the web fail to compile until each gets a survey entry | H / L | Expected; typecheck lists them (`type-tiles.ts`, `composer-sections.ts`, `fields/registry.ts`) |
| Merge conflicts with 054/055 on `specs/README.md`, `PLAN.md` and `adr.md` numbering | M / L | Numbers are reserved (D518–D530, ADR-089); rebase before PR 1 |
| The public page shows "open" for up to 5 min after the deadline | M / L | Accepted (D525): the absolute deadline is shown and visitors can't act on it |

## Settle before starting

- [ ] **FR-033 versus D527**: the spec lists changing either visitor setting in the deck's activity
  log. The per-survey flag is logged there. The deck flag has no item, so this plan records it as a
  `deck.survey_visitors` decision event only. Confirm in `/speckit-analyze`, or amend FR-033 to say
  "the survey's visitor setting".

## Complexity Tracking

None. The Constitution Check has no violations.
