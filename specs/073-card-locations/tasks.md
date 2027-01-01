---

description: "Tasks for 073 Card locations"
---

# Tasks: Card locations

**Input**: Design documents from `specs/073-card-locations/` ([plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md))

**Prerequisites**: re-check D735–D760, ADR-105 and the migration number against main (plan § Settle before starting). A Geoapify key in the local `.env` for T001. The three env vars are approved; no other one, and no new package.

**Tests**: REQUIRED (constitution V). Every row of the plan's traceability table maps to a test task below.

**E2E tier**: smoke for one step in the card journey, full for the rest, from plan Technical Context.

## Format: `[ID] [P?] [Story] [Tier?] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US5 from spec.md
- **[Tier]**: `[unit]`, `[int]`, `[e2e:smoke]`, `[e2e:full]`
- **UI tasks** name their sibling and end with "Screenshots", which means: phone 412 px and desktop 1280 px, light and dark, plus 360 px in English and in Hebrew, compared with the sibling (constitution X)

---

## Phase 1: Settle before building

**Purpose**: the two facts that the design rests on and that can't be read from documents.

- [ ] T001 Matching probe (D739–D741). `createGeoapifyClient` in apps/api/src/places/geoapify.ts per contracts/card-locations-api.md "The service", with data-model.md `Limits.timeout`, results mapped to data-model.md `Position.precision`, `Position.label`, `Position.city` and `Position.countryCode`; `pickMatch(results, home)` in apps/api/src/places/match.ts with data-model.md `Match.minConfidence`, `Match.lead`, `Match.samePlaceMetres`, `Match.homeKm` and `Match.types`; apps/api/scripts/places-probe.ts with the script `places:probe` and the prepared list of SC-002 (public places only). Run it with a real key. Adjust the thresholds in match.ts and data-model.md together, and note the counts in implementation-notes.md. **Stop and ask the maintainer if there is no key or SC-002 is not met.** Model for the client: apps/api/src/domains/cloudflare.ts, over `createSafeJsonFetch`.
- [ ] T002 Real map links (D745): in implementation-notes.md, a list of links shared from Google Maps, Apple Maps, Waze and OpenStreetMap on Android and iPhone (named place, dropped pin, short link), and where each short link leads when opened from the staging server, consent page included. Public places only. **Stop and ask the maintainer for the links that can't be made on this machine.**
- [ ] T003 [P] [unit] apps/api/src/places/geoapify.test.ts: the exact path and parameters of both requests and nothing else sent; each row of the contract's "The service answers" table; over-long values are cut; the private-address check is off only for a changed address; neither the key nor the text in a log line, result or error. apps/api/src/places/match.test.ts, with answers recorded by T001: one place; a clear lead; several close together; several towns with and without a home area; two near the home area; a far place named in full in spite of a home area; only a wider place; city and region of one name; low confidence; no result. Depends on T001.

**Checkpoint**: SC-002 is met on the prepared list, or the maintainer has decided.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: the columns, the shared rules and the field in every answer. All stories read these.

- [ ] T004 Migration packages/db/migrations/<next>_*.sql with its hand-written down file in migrations/down/, and the columns in packages/db/src/schema/items.ts and decks.ts: `items.location` with CHECK `items_location_chk` and index `items_location_waiting_idx`, `decks.home_area` with CHECK `decks_home_area_chk`, and the six-argument `item_search_text` with `items.search_text` and `items_search_trgm_idx` made again, all per data-model.md "Location", "Home area" and "Search text" (D735, D738, D753, D755). Leave the `items_set_updated_at` trigger alone. Models: `items_cover_chk`, migrations 0009 and 0013. Run the migration round trip.
- [ ] T005 [P] Shared module packages/shared/src/location/index.ts and coordinates.ts, exported as `./location` in packages/shared/package.json, without zod: reading a pair of coordinates (D748), the maps address (D756), and the length constant of data-model.md `Location.text`. Schemas in packages/shared/src/schemas/location.ts: data-model.md `Location.text`, `Location.by`, `Location.state`, `Location.place`, `Location.candidates`, `Position.lat`, `Position.lng`, `Position.precision`, `Position.label`, `Position.city`, `Position.countryCode`, `HomeArea.label`, `HomeArea.lat`, `HomeArea.lng`, and Location input. Limits `Limits.memberSearches` and `Limits.searchResults` of data-model.md in usage-limits.ts.
- [ ] T006 [P] [unit] packages/shared/src/location/coordinates.test.ts (pairs with spaces, signs and both separators; out of range; a phone number, a date, a price and one number are not coordinates; the maps address) and packages/shared/src/schemas/location.test.ts (each row of data-model.md "Location input"; `by`, `state` and `candidates` in a body are refused; each limit at its edge, counted in code points). Depends on T005.
- [ ] T007 [P] Env: `GEOCODING_API_KEY`, `GEOCODING_API_URL` and `GEOCODING_DAILY_LIMIT` (data-model.md `Limits.daily`) in apps/api/src/env.ts with env.test.ts, .env.example, infra/docker-compose.yml and docker-compose.production.yml (`api` and `worker`), README.md, infra/README.md, and a CHANGELOG.md entry marked as not a deploy blocker.
- [ ] T008 Helpers in apps/api/src/places/item-location.ts with item-location.test.ts [unit]: Location input to the stored value, with "unchanged" and coordinates; an event's column from its old and new payload; the location an answer may give for a card (D736, D737). Test each row of data-model.md "Location input" and each rule for events, also an old event without a stored location: its answer has the event's text, and its column stays `NULL` when its other fields change or the same text is sent again. Depends on T005.
- [ ] T009 The field in every answer, per data-model.md "Answers": packages/shared/src/schemas/item.ts, public.ts and deck.ts, apps/api/src/lib/mappers.ts, services/item-dtos.ts, services/public-dtos.ts and the deck answer. Fix the typed fixtures (apps/web/src/test/fixtures.ts, editor/EditorPreview.tsx) and test both mappers [unit] (lib/mappers.test.ts and the public one). Run `pnpm api:openapi`. Depends on T004, T008.
- [ ] T010 [P] Daily window (D743): an optional window in apps/api/src/services/rate-limit.service.ts and lib/rate-window.ts, the purge age data-model.md `Limits.counterAge`, and the two counter keys of data-model.md "Limits". rate-limit.service.test.ts [unit]: a daily count survives a purge late in the day and starts again at 00:00 UTC; the hourly limits behave as before.

**Checkpoint**: cards and decks carry the new fields, always empty.

---

## Phase 3: User Story 1 - Say where a card is (Priority: P1) 🎯 MVP

**Goal**: people set, search, change and remove a location; readers and visitors see it; the sweep finds the position behind a text.

**Independent Test**: one card with a picked place, one with a city name, one with a text nobody can find. See each on the card, its page and the public page. Find the first by its city. Change one, remove one.

### Tests for User Story 1 (write first)

- [ ] T011 [US1] [int] apps/api/test/locations.int.test.ts, writing: every row of data-model.md "Location input" on create and edit; each card type; each role that may edit succeeds and each other gets today's refusal; raw writes that break either CHECK fail; an event's text and column stay together on create, edit and clear, and a contradicting body is 422; an old event (`NULL` column) answers its text, and a title edit keeps both the text and the `NULL`; a person's change logs `location` and no content, and `updatedAt` stays except for an event's text; removing a location keeps it empty; the public pages are purged; visitors get exactly `text`, `lat`, `lng`; the personal export has the locations. Depends on T009.
- [ ] T012 [US1] [int] Same file, search: member and visitor search find a card by its text and by a city that the text doesn't name; an unrevealed reminder isn't found by its location; the search text of a card made before the migration is byte for byte the same, and so is that of a removed location. Depends on T011.
- [ ] T013 [US1] [int] Same file, the sweep with an injected client: each outcome of data-model.md "States"; a text changed, removed or chosen during the lookup keeps the person's value; proposed and published cards are looked up, archived, deleted and discarded ones aren't, and are once they are restored; cards of a deleted deck aren't; cards with `NULL` are never picked, also after a title edit of an old event; no key, a used-up day and a failure leave the card waiting, and a later run finds it; coordinates set by automation become the address, also when that address is longer than the text may be, and a person's coordinates and an event's stay; the daily count is shared with searches; the public pages are purged and the embedding is queued after a write. Depends on T012.
- [ ] T014 [P] [US1] [unit] apps/api/src/services/places.service.test.ts (each row of the contract's "Case" table; the decision events with exactly their fields; the language and home area sent) and apps/api/src/jobs/place-sweep.test.ts (data-model.md `Limits.batch` and `Limits.pause` with a fake clock; stops at the first failure with one event; one event at start without a key). Depends on T001, T009, T010.
- [ ] T015 [P] [US1] [unit] apps/web/src/editor/fields/LocationField.test.tsx (typing; "Find place" by button and Enter without submitting the form; results, none, unavailable, limited, offline; picking, "Keep as text", clearing; the credits; labels for a screen reader), cards/CardLocation.test.tsx (link with a position, text without, nothing when null or missing as in a cached card) and editor/draft.test.ts (an old draft opens; what is sent for untouched, typed, picked, kept and removed), and editor/CardEditor.test.tsx (the field is there for every card type, for each role that may edit; an old event opens with its location text, and saving only a new title sends that text unchanged). apps/api/src/public/render-item.test.ts and privacy.test.ts (with and without a key). Depends on T009.

### Implementation for User Story 1

- [ ] T016 [US1] Writing in apps/api/src/services/items.service.ts and repositories/items.repo.ts through T008, on every path that writes an event's payload as well (`updatePayloadIf` and event-cards.repo `setPayload` keep the column when the text is unchanged); the card's location in apps/api/src/events/diff-fields.ts with its unit test (D758); `location` in the create and edit bodies. Model: how `cover` is written. Run `pnpm api:openapi`. Depends on T011.
- [ ] T017 [US1] apps/api/src/services/places.service.ts and places.events.ts: search and look up one card, over the client of T001 and the counters of T010, with data-model.md `Limits.memberSearches` and `Limits.searchResults`; wired in services/index.ts. Model: services/query-budget.ts. Depends on T014.
- [ ] T018 [US1] Route `POST /decks/{id}/places/search` in apps/api/src/routes/places.ts per the contract, in app.ts, classified `deck` in access/route-scope.ts, with a request in apps/api/api.http. Run `pnpm api:openapi`. Integration cases (rights, stranger 404, 422, 429 with `Retry-After`) in locations.int.test.ts. Model: the link preview route in routes/media.ts. Depends on T013, T016, T017.
- [ ] T019 [US1] Job apps/api/src/jobs/place-sweep.ts with its queue in jobs/queues.ts and ensure-queues.ts and its schedule in worker.ts, only when a key is set; the two queries (pick waiting, write only if unchanged) in repositories/items.repo.ts, per the `place-sweep` row of data-model.md "Who writes a location"; data-model.md `Limits.batch` and `Limits.pause` (D742). Model: jobs/reminder-sweep.ts. Depends on T013, T017.
- [ ] T020 [P] [US1] Ask: the location's text and city in apps/api/src/ai/payload-text.ts with its test [unit], not twice for an event. Depends on T009.
- [ ] T021 [P] [US1] Personal export: packages/shared/src/account-export.ts, apps/api/src/repositories/account-export.repo.ts and services/export.service.ts, with account-export.test.ts [unit]. Depends on T009.
- [ ] T022 [P] [US1] Public page: the location line in apps/api/src/public/render-item.ts, for an event the existing line as a link when it has a position; the entry with the credits in public/privacy.ts when a key is set (D756, D759). Sibling: `.event-location`. Screenshots. Depends on T015.
- [ ] T023 [US1] Field: apps/web/src/api/places.ts and editor/fields/LocationField.tsx with data-model.md `Location.text` as the input's limit, search on the button, results, "Keep as text", clear, and the credits. Siblings: editor/fields/LinkEditorFields.tsx with FetchPreview.tsx, and `.browse-list__row` for the results. Screenshots of empty, results and picked. Depends on T015, T018.
- [ ] T024 [US1] The field in the "Details" section of apps/web/src/editor/CardEditor.tsx for every type, in place of the event's own location input in fields/EventFields.tsx, with draft.ts, event-draft.ts, validate.ts and problem-fields.ts. Sibling: the other fields of "Details". Screenshots of a text card and an event. Depends on T023.
- [ ] T025 [P] [US1] Reading: apps/web/src/cards/CardLocation.tsx in cards/Card.tsx, cards/EventCard.tsx, browse/FullView.tsx and the card's page, the text in `<bdi>`. Siblings: `.event-location` and the "last checked" line. Screenshots of a card with a full footer and of a long location in the full view. Depends on T015.
- [ ] T026 [US1] [e2e:smoke] The fake service e2e/fake-geocoder/server.mjs per the contract, in infra/docker-compose.e2e.yml and e2e/run.ts (model: e2e/fake-cloudflare), and one step in e2e/tests/smoke/items.spec.ts: pick a place while creating a card and see it on the card as a link (D760). Depends on T019, T024, T025.

**Checkpoint**: locations work end to end by hand; everything automatic is still missing.

---

## Phase 4: User Story 2 - Locations that fill in by themselves (Priority: P1)

**Goal**: shares, emails and new link cards arrive with their location.

**Independent Test**: share a page with one address in its data, a named map link, a coordinates link, an event page and a page with three branches. The first four get the right position, the fifth none.

### Tests for User Story 2 (write first)

- [ ] T027 [P] [US2] [unit] packages/shared/src/location/map-link.test.ts with the links of T002: named place, pin, coordinates, name only, consent page, the visible map ignored, short links as unknown, other sites and lookalike hosts as nothing. apps/api/src/fetch/page-places.test.ts: one place with and without a point, the same place twice, several, only a publisher, organisation, author or seller, malformed data. Depends on T002, T005.
- [ ] T028 [P] [US2] [unit] apps/api/src/places/choose-location.test.ts: each source alone and each pair in the order of FR-012; an event with a page address; several addresses with data-model.md `Location.candidates` at its limits; the same address written twice; too long and empty texts per the `proposeItem` row of data-model.md "Who writes a location"; no smart share. Depends on T005.
- [ ] T029 [US2] [int] apps/api/test/locations.int.test.ts, ingestion and review: one share per source gives the location as `auto`, by share and by email; a map link inside a longer caption; several addresses give candidates and no text; no source gives `NULL`; a share never waits for the client; an auto-published card keeps the location; publishing keeps it; editing a proposal makes it a person's; applying a proposal to a card follows data-model.md "Who writes a location", events included. Depends on T018.
- [ ] T030 [P] [US2] [unit] apps/api: link-preview.service.test.ts (a location beside the preview and also without one; absent when nothing is found) and review/review-helpers.test.ts (the merge rule). apps/web: draft.test.ts (filled only while untouched, and gone when the address changes before a touch), LocationField.test.tsx ("Found automatically" until a person sets it) and review-diff.test.ts. Depends on T024.

### Implementation for User Story 2

- [ ] T031 [P] [US2] packages/shared/src/location/map-link.ts (D745). Depends on T027.
- [ ] T032 [P] [US2] apps/api/src/fetch/page-places.ts, called by fetch/extract-page.ts (D746). Depends on T027.
- [ ] T033 [US2] apps/api/src/places/choose-location.ts (D747), given the final address, page places and extracted addresses from fetch/normalize-source.ts and jobs/ingest.ts, and stored by ingest/propose.ts. The final address of a map link is kept when its page can't be read. Depends on T028, T029, T031, T032.
- [ ] T034 [US2] Merge rule in apps/api/src/review/review-helpers.ts and what publish and apply write in review/publish-proposal.ts and services/review.service.ts (D757). Depends on T030, T033.
- [ ] T035 [US2] Link preview: optional `location` in packages/shared/src/schemas/media.ts, apps/api/src/services/link-preview.service.ts and routes/media.ts (D749); apps/web/src/api/media.ts and editor/fields/LinkEditorFields.tsx fill the untouched field. Sibling: how the fetched title is filled in. Screenshots of a fetched link with its location. Run `pnpm api:openapi`. Depends on T030, T031, T032.
- [ ] T036 [US2] Web review: the field in apps/web/src/review/ReviewEditForm.tsx, the line in ReviewCard.tsx, the change in ReviewDiff.tsx and review-diff.ts, and "Found automatically" in LocationField.tsx for people who can edit. Siblings: how review shows the cover and the "last checked" date. Screenshots of a proposal and of a diff. Depends on T034.

**Checkpoint**: shared places arrive placed.

---

## Phase 5: User Story 3 - Import notes with their places (Priority: P2)

**Goal**: files carry a location per card.

**Independent Test**: import a sections file and a CSV with locations, publish, and see each location, with positions for those that can be found.

### Tests for User Story 3 (write first)

- [ ] T037 [P] [US3] [unit] packages/shared/src/import/parse-sections.test.ts and parse-notes.test.ts (its CSV cases): the field and the column, letter cases, Hebrew; empty, repeated and too long per data-model.md `ImportRow.location`, with the source line; `location:` in a card's body stays text. apps/web/src/import/preview-rows.test.ts: an edited row keeps its location and its error. apps/api/scripts dry run: a bad one is listed. Depends on T005.
- [ ] T038 [US3] [int] apps/api/test/locations.int.test.ts: imported locations are a person's and wait, coordinates have their point at once; the import doesn't call the client; publish and bulk publish keep them; a too long one refuses the request, writes nothing and is counted as `invalid_row`. Depends on T029.

### Implementation for User Story 3

- [ ] T039 [US3] Parser and request: data-model.md `ImportRow.location` in packages/shared/src/import/{constants,note-row,parse-sections,parse-csv,to-draft}.ts and schemas/import.ts; server in apps/api/src/services/imports.service.ts and ingest/import-rows.ts. Model: `as-of`. Run `pnpm api:openapi`. Depends on T033, T037, T038.
- [ ] T040 [US3] Preview line in apps/web/src/import/ImportPreviewRow.tsx and preview-rows.ts, and the field in the usage text of apps/api/scripts/lib/import-notes-cli.ts. Sibling: the row's `as-of` line. Screenshots with a good and a bad row. Depends on T039.

**Checkpoint**: the community notes can be imported with their places.

---

## Phase 6: User Story 4 - A nudge when Gobbit can't tell (Priority: P2)

**Goal**: one quiet line for editors, three answers, gone after any of them.

**Independent Test**: a card whose location fits several places shows the line to an editor and not to a reader. Each of the three answers removes it.

### Tests for User Story 4 (write first)

- [ ] T041 [P] [US4] [unit] packages/shared/src/location/address-line.test.ts (addresses in English, Hebrew and Greek; a phone number, price, date, recipe line and plain sentence with a street word are not; the first of several lines). apps/web/src/cards/LocationPrompt.test.tsx (each state of data-model.md "States"; only for people who can edit; absent on archived cards and in Browse), review/ReviewCard.test.tsx (the line shows on a proposal) and LocationField.test.tsx (candidates offered; each answer; no "Not relevant" on an event, where "Keep as text" ends the prompt; the offered line, not after "Not relevant"). Depends on T036.

### Implementation for User Story 4

- [ ] T042 [P] [US4] packages/shared/src/location/address-line.ts (D752). Depends on T041.
- [ ] T043 [US4] The prompt, the candidates, "Not relevant" (not on an event) and the offered line in apps/web/src/editor/fields/LocationField.tsx; the line on the card's page in cards/LocationPrompt.tsx and routes/i.$itemId.tsx, and on a proposal in review/ReviewCard.tsx, opening the editor at the field (D751). Siblings: FetchPreview.tsx's state line, and the inline indicators of docs/design/ui-system.md. Screenshots of the field with candidates of a proposal and of the card's page. Depends on T041, T042.

**Checkpoint**: nothing unclear stays unnoticed, and nobody is nagged.

---

## Phase 7: User Story 5 - A home area for the deck (Priority: P3)

**Goal**: owners set an area that settles texts that fit several towns.

**Independent Test**: "Herzl 10" is unclear before and placed in the home town after; a full address abroad is placed abroad.

### Tests for User Story 5 (write first)

- [ ] T044 [US5] [int] apps/api/test/locations.int.test.ts: owners set, change and clear it, also on a personal deck; each other role gets 403 with the existing refusal event; the same value again logs nothing; the client gets it as preference for the sweep and for searches; earlier matches stay; neither the public deck answer nor the public page has it; the export has it. Depends on T038.

### Implementation for User Story 5

- [ ] T045 [US5] Server: data-model.md `HomeArea.label`, `HomeArea.lat` and `HomeArea.lng` in the edit body of packages/shared/src/schemas/deck.ts, apps/api/src/services/decks.service.ts (compare by content), repositories/decks.repo.ts and deck-admin-queries.ts; the value given to the client and to `pickMatch` in places.service.ts (D755). Run `pnpm api:openapi`. Depends on T044.
- [ ] T046 [US5] Settings: the home area in apps/web/src/deck-admin/DeckSection.tsx, with the search of LocationField.tsx, for owners; other members with settings read it; with its test [unit]. Sibling: the `language` block. Screenshots. Depends on T036, T045.

**Checkpoint**: all stories work.

---

## Phase 8: Close-out

- [ ] T047 [e2e:full] e2e/tests/full/locations.spec.ts against the fake service: a typed city gets its link after the sweep and is found by search; a visitor sees it on the public page; an unclear one shows the line to the editor and not to a reader, and each answer removes it; the home area settles the same text; a failing service leaves the text and the save works; a shared map link arrives with its location. Hebrew at 360 px has no sideways scroll in the field, on the card and on the public page. Models: links.spec.ts, last-checked.spec.ts. Depends on T040, T043, T046.
- [ ] T048 [P] Docs: new docs/design/locations.md (states, sources, matching, sweep, limits, credits, deviations) with one line and an ADR row in docs/architecture.md, ADR-105 in docs/adr.md; the field in data-model.md, ingestion.md, search.md, events.md and privacy.md, the daily window in auth.md, the fake in testing.md (all under docs/design/); the import field in README.md; one ground-rule line in CLAUDE.md.
- [ ] T049 Run quickstart.md, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm test:int`, `pnpm test:search` without a cache update, the smoke and full specs touched here, and `pnpm build:web && pnpm budget`. Time quickstart scenario 1 for SC-001. Update B6 in the Tracking section of community-go-list.md. Depends on all.

---

## Dependencies & Execution Order

- **T001** can end the feature or change the vendor; nothing starts before it. **T002** blocks only T027.
- **Foundational** (T004, T005 → T008 → T009; T010) blocks every story. T007 needs nothing.
- **US1** needs Foundational. **US2** needs US1. **US3** needs the storing in T033. **US4** needs US2's field. **US5** needs US1 and the field as T036 leaves it.
- locations.int.test.ts is edited by T011, T012, T013, T018, T029, T038, T044 in that order. LocationField.tsx by T023, T036, T043; T046 reuses it, so T043 and T046 don't run together.
- `pnpm api:openapi` runs in T009, T016, T018, T035, T039 and T045, never in parallel.

## Parallel Example: User Story 1

```text
T014 service and sweep tests | T015 web and public page tests
then T020 Ask | T021 export | T022 public page | T025 reading, while T016 → T017 → T018 → T023 runs
```

## Implementation Strategy

1. Probe first: if the matching isn't good enough, stop.
2. Foundational, then US1: a location by hand (MVP). Then US2, which is the point of the request.
3. US3 before the community import; US4 and US5 after it if time is short.
4. Close-out: e2e, docs, full run. One PR.
