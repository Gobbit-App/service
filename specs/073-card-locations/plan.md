# Implementation Plan: Card locations

**Branch**: `073-card-locations` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md) | **Roadmap**: `community-go-list.md` B6 (before D3, the import of the community notes)

**Input**: Feature specification from `/specs/073-card-locations/spec.md`

## Summary

Every card gets one nullable location: a text, who it comes from, what is known about its position, and the position. New proposals take it from an event, a map link, page data or the address the existing extraction found. People set it in the editor and in review by searching, or as plain text. A sweep in the worker looks waiting texts up through Geoapify and applies only clear matches; the rest gives editors one quiet line. An optional home area per deck settles texts that fit several towns. There is no map.

## Starting point

main @ `e3df7d8`, latest migration `0047_reader_language`. Builds on the card cover (one optional object per card with absent/`null` semantics), the last checked date (import field, merge rule, no "Edited"), event cards (their location text), the link preview, `safe-fetch`, the rate counters and the reminder sweep's schedule.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi`, Drizzle, pg-boss, React + Vite + TanStack Router and Query. No new package. One new external service, Geoapify, optional.

**Storage**: PostgreSQL 17: one nullable `jsonb` column on `items`, one on `decks`, a new version of the search text function

**Testing**: Vitest unit, integration with Testcontainers, Playwright with a fake geocoder

**E2E tier**: smoke for one step in the existing card journey (`items.spec.ts`: pick a place while creating a card), because creating and editing a card, an env var and a third-party call are smoke criteria; full for everything else (`locations.spec.ts`: secondary paths, roles, prompts, home area, unavailable service).

**UI reference**: `editor/fields/LinkEditorFields.tsx` with `FetchPreview.tsx` (an input, one button that fetches, a state line) for the location field; `.browse-list__row` for the results; `.event-location` in `cards/EventCard.tsx` for the line on a card; the "last checked" line of `cards/Card.tsx` for its place among the card's lines; the `language` block of `deck-admin/DeckSection.tsx` for the home area; the `as-of` line of `import/ImportPreviewRow.tsx` for import; `.event-location` in `public/render-item.ts` for the public page.

**Past bugs**: `button-rows-wrap` and `reaction-buttons-wrap` (three answers to the prompt and the field's buttons in one row: screenshots at 360 px, English and Hebrew); `card-footer-chips-under-age` (a new line on the card beside a full footer); `import-edit-dropped-source` (an edited preview row keeps its location); `import-errors-source-line` (the row error names the source line); `shared-caption-url` (a map link inside a shared caption is found); `long-card-over-cap` (a long location doesn't break the full view); `test-locale-and-date-language` (tests fix the language); `racy-button-assertion` (await the results).

**Target Platform**: Docker Compose behind Caddy; PWA on Android Chrome and iPhone Safari

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: SC-004, met by `Limits.batch` and `Limits.pause`. No request path waits for the service except a person's own search

**Constraints**: web initial bundle ≤ 150 KB gzip (the shared location module is zod-free; the field is in the editor's chunk); the service's terms; the three approved env vars only

**Scale/Scope**: hundreds to low thousands of cards per deck; an import of several hundred at once

## Constitution Check

_Gate checked before research and again after design: pass, one justified exception (VIII)._

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | Routes parse; `items.service`, `places.service` and `decks.service` hold the rules; the sweep's queries are in `items.repo` |
| II. One source of truth for contracts | Schemas in `@gobbit/shared`; one shared module for coordinates, map links, address lines and the maps address; `pnpm api:openapi` |
| III. Invariants live in the database | A CHECK for each new column; generated search text; hand-written down file. The state's rules that depend on who writes are in one helper, tested with integration tests |
| IV. Private by default | A location travels with its card and every existing visibility rule; visitors get text and point only; the new route is classified `deck` and needs `item.create`; all calls go through `safe-fetch`. Automation applies a location without review only to what already goes out without review: a card its owner auto-publishes, or a text a person wrote |
| V. Tests at the right tier | Unit, int, one smoke step, full e2e; traceability below |
| VI. Lean, offline-first web | Subpath import, no zod, no map, no package; locations are part of the cached card; search needs a connection and says so |
| VII. Simple, optional, deployable | Off without a key, with everything else working. Three env vars, all with a default or optional, approved by the maintainer |
| VIII. Accountable by default | Decision events for each lookup and each unavailable search; activity log for people's changes. The daily limit is an env var. **Exception**: the member's hourly search limit is a constant (Complexity Tracking) |
| IX. Reuse before writing | See Pruned; cover semantics, import path, merge patch, rate counters, sweep schedule, guarded fetch, purge and embed queue are reused |
| X. One UI system | Named siblings, tokens only, logical properties, `<bdi>` for the text; screenshots on every UI task |

### Pruned

| Considered | Why it is out |
|------------|---------------|
| A side table for locations | One per card, read with the card (D735) |
| PostGIS, a spatial index | No spatial question is asked yet (D735) |
| A lookup job per card beside the sweep | One path is enough within SC-004 (D742) |
| A count of attempts or a back-off | Random order and stopping at the first failure do the work (D742) |
| Suggestions while typing | More calls and a new control for the same result (D744) |
| Signed or re-checked search results | An editor can only misplace their own deck's card (D737) |
| A map, a map library, tiles | Out of scope in the spec |
| A new permission | `item.create` and `item.update` fit |
| A usage-poll source, a new metric | The logger counts decisions already (D758) |
| A list or count of cards without a location | Out of scope in the spec |
| JSON-LD on public pages | Out of scope in the spec |
| A home area guessed from the cards | Surprising, and wrong when it matters (D755) |

## Decisions this plan pins down

Full reasoning in [research.md](research.md). D735, D739, D741 and D742 become ADR-105.

| ID | Decision |
|----|----------|
| D735 | One nullable `jsonb` column on `items` |
| D736 | An event's text stays in its payload; the column holds the position for exactly that text |
| D737 | Input: absent, `null`, a text, a text with a place, a text with `place: null` |
| D738 | Not in the "Edited" trigger |
| D739, D740 | Geoapify, one client through the guarded fetch |
| D741 | Clear match: one pure function, thresholds from a probe |
| D742 | One sweep a minute, no queue at the write paths |
| D743 | Daily and hourly limits in `rate_limit_counters`; the purge keeps a day |
| D744 | `POST /decks/{id}/places/search`, on a button |
| D745–D748 | Map links, page data, the order of sources, coordinates |
| D749 | Link preview answers a location beside the preview |
| D750 | No backfill |
| D751, D752 | Prompt from the state; offered address lines are found on the device |
| D753, D754 | Search text gains text and city; a new city re-embeds the card |
| D755 | `decks.home_area`, owners only |
| D756 | Members get all, visitors text and point; one shared maps address |
| D757 | Import field and column; a person's choice on the target stays |
| D758 | Activity log for people, decision events for lookups |
| D759 | Privacy entry and credits |
| D760 | A fake service in e2e; one smoke step |

## Project Structure

### Documentation (this feature)

```text
specs/073-card-locations/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md
├── contracts/card-locations-api.md
├── checklists/  tasks.md  review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/db/src/schema/{items,decks}.ts, migrations/<next>_*.sql, migrations/down/<next>_*.down.sql
packages/shared/src/location/                    # new; `./location` in package.json, zod-free
  index.ts  coordinates.ts  map-link.ts  address-line.ts
packages/shared/src/schemas/location.ts          # new
packages/shared/src/schemas/{item,public,deck,import,ingest,media}.ts, usage-limits.ts, account-export.ts
packages/shared/src/import/{constants,note-row,parse-sections,parse-csv,to-draft}.ts
apps/api/src/places/                             # new
  geoapify.ts  match.ts  item-location.ts  choose-location.ts
apps/api/src/services/places.service.ts          # new: search, budget, look up one card; places.events.ts beside it
apps/api/src/routes/places.ts                    # new; routes/media.ts, apps/api/api.http
apps/api/src/jobs/place-sweep.ts                 # new
apps/api/src/jobs/{queues,ensure-queues}.ts, worker.ts, app.ts, services/index.ts, env.ts
apps/api/src/services/{items,review,decks,imports,ingest,link-preview,public-dtos,export,rate-limit}*.ts
apps/api/src/repositories/{items,event-cards,decks,account-export}.repo.ts, deck-admin-queries.ts, lib/{mappers,rate-window}.ts
apps/api/src/fetch/{extract-page,normalize-source}.ts, fetch/page-places.ts   # the last is new
apps/api/src/ingest/{propose,import-rows}.ts, jobs/ingest.ts, review/{review-helpers,publish-proposal}.ts
apps/api/src/events/diff-fields.ts, access/route-scope.ts, ai/payload-text.ts
apps/api/src/public/{render-item,privacy}.ts
apps/api/scripts/places-probe.ts, scripts/lib/import-notes-cli.ts
packages/api-client/                             # regenerated
apps/web/src/editor/fields/{LocationField,EventFields}.tsx, fields/LinkEditorFields.tsx, editor/{CardEditor,EditorPreview}.tsx
apps/web/src/editor/{draft,event-draft,validate,problem-fields}.ts
apps/web/src/review/{ReviewEditForm,ReviewCard,ReviewDiff}.tsx, review-diff.ts
apps/web/src/cards/{Card,EventCard,CardLocation,LocationPrompt}.tsx   # the last two are new
apps/web/src/routes/i.$itemId.tsx, browse/FullView.tsx, deck-admin/DeckSection.tsx
apps/web/src/import/{ImportPreviewRow.tsx,preview-rows.ts}, api/{places,media}.ts, test/fixtures.ts
e2e/fake-geocoder/server.mjs, e2e/run.ts, e2e/tests/smoke/items.spec.ts, e2e/tests/full/locations.spec.ts
infra/docker-compose{,.e2e,.production}.yml, .env.example, README.md, infra/README.md, CHANGELOG.md
docs/design/locations.md                         # new; docs/{architecture,adr}.md, the docs/design/ files named in T048, CLAUDE.md
```

**Structure Decision**: new server code sits in one folder, `places/`, beside `domains/` and `google/`, the other service clients. One shared subpath, because ingest, the link preview, the editor and the public page need the same parsers and the same maps address.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001, FR-002 shape and limits | CHECK, schemas | `locations.int.test.ts`, int (raw writes refused); `schemas/location.test.ts`, unit |
| FR-003 no position of another text | `item-location.ts`, mapper | `item-location.test.ts`, `mappers.test.ts`, unit; `locations.int.test.ts`, int (edit, propose, merge) |
| FR-004 shown to every reader, maps app only with a position | card, full view, card page, public page | `CardLocation.test.tsx`, `render-item.test.ts`, unit; `locations.spec.ts`, e2e full |
| FR-005 found by text and city; old cards' search text unchanged | SQL function | `locations.int.test.ts`, int (member, visitor; before and after the migration); `payload-text.test.ts`, unit; `pnpm test:search` unchanged |
| FR-006 export | export repo and schema | `account-export.test.ts`, unit; `locations.int.test.ts`, int |
| FR-007 rights | existing `item.create` / `item.update` | `locations.int.test.ts`, int (every role); `CardEditor.test.tsx`, unit |
| FR-008, FR-030 search, five results, credits | places service, `LocationField` | `places.service.test.ts`, `LocationField.test.tsx`, unit; `items.spec.ts`, e2e smoke |
| FR-009, FR-010, FR-017, SC-005 the text stays, a person's choice stays | conditional write in the repo | `locations.int.test.ts`, int (the text changed or removed while the lookup runs) |
| FR-011 log and no "Edited" | diff, trigger column list | `diff-fields.test.ts`, unit; `locations.int.test.ts`, int |
| FR-012, SC-003 order of sources | `chooseLocation` | `choose-location.test.ts`, unit; `locations.int.test.ts`, int (one share per source) |
| FR-013 one place, never a publisher; candidates | `page-places.ts`, `chooseLocation` | `page-places.test.ts`, `choose-location.test.ts`, unit |
| FR-014 a map link's place, not its view | `map-link.ts` | `map-link.test.ts`, unit (real links) |
| FR-015 clear matches only | `match.ts` | `match.test.ts`, unit (recorded answers); the probe, by hand (SC-002) |
| FR-016, FR-020, FR-022 mark and prompt, editors only | `LocationField`, `LocationPrompt` | their `.test.tsx`, unit; `locations.spec.ts`, e2e full |
| FR-018 link card prefilled when untouched | link preview service, draft | `link-preview.service.test.ts`, `draft.test.ts`, unit |
| FR-019, SC-007 old cards | `NULL` is never picked; an old event answers its own text | `locations.int.test.ts`, int (sweep over old cards, title edit of an old event); `CardEditor.test.tsx`, unit (the text survives a title edit) |
| FR-021 address lines | `address-line.ts` | `address-line.test.ts`, unit (English, Hebrew, Greek, and texts that aren't addresses) |
| FR-023 owners only, a preference, not public | decks service, `match.ts` | `locations.int.test.ts`, int; `match.test.ts`, unit; `locations.spec.ts`, e2e full |
| FR-024 import, refused twice | parser, schema | `parse-sections.test.ts`, `parse-notes.test.ts`, `preview-rows.test.ts`, unit; `locations.int.test.ts`, int |
| FR-025 publish and merge | merge patch | `review-helpers.test.ts`, unit; `locations.int.test.ts`, int |
| FR-026 limits; the daily count survives a purge | places service, rate limit service | `places.service.test.ts`, `rate-limit.service.test.ts`, unit; `locations.int.test.ts`, int |
| FR-027, SC-006 waits and recovers | sweep | `place-sweep.test.ts`, unit; `locations.int.test.ts`, int (no key, failure, then success) |
| FR-028, FR-029 events without content; what is sent | places service, client | `places.service.test.ts`, `geoapify.test.ts`, unit (exact parameters, no key or text in any log line) |
| FR-029, FR-030 privacy page | `privacy.ts` | `privacy.test.ts`, unit (with and without a key) |
| FR-031 visitors get text and point | public DTO | `locations.int.test.ts`, int (exact keys) |
| FR-032 public page fresh | purge after commit | `locations.int.test.ts`, int (purge called by the edit and by the sweep) |
| SC-004 rate | `Limits.batch`, `Limits.pause` | `place-sweep.test.ts`, unit (calls per run and spacing with a fake clock) |
| SC-008 fits a phone | styles | screenshots at 360 px, English and Hebrew |

SC-001 is checked by hand in quickstart scenario 1.

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| A lookup decides whether a card gets a position | `location.lookup` | found, unclear, not_found | item, deck, job id | info | aggregate: share of each outcome through the decision counter | none; a falling share of `found` is read on the dashboard | `places.service.test.ts`, unit |
| Lookups are put off | `location.lookup` | deferred · no_key, over_budget, provider_error | job id | warn (`no_key` info) | rate: the decision counter by outcome | the existing rule for repeated warnings; every run for an hour | `place-sweep.test.ts`, unit |
| A person's search can't be served | `place.search` | unavailable · no_key, over_budget, provider_error | deck, actor, request id | warn (`no_key` info) | as above | as above | `places.service.test.ts`, unit |
| A person's search is limited | the existing rate-limit event | 429 | as today | as today | as today | as today | `locations.int.test.ts`, int |
| A person sets, changes or removes a location | `item_events` row, kind `updated`, same transaction | done | item, deck, actor, `changes: ['location']` | audit row | the deck's activity log | none | `locations.int.test.ts`, int |
| An owner changes the home area | the existing deck change event | done; refused · `not_owner` | as today | as today | as today | as today | `locations.int.test.ts`, int |
| An import row with a bad location is refused | the existing import decision event | refused · `invalid_row` | as today | as today | as today | as today | `locations.int.test.ts`, int |

**Operator controls**: `GEOCODING_API_KEY` (unset stops all calls), `GEOCODING_DAILY_LIMIT`, `GEOCODING_API_URL`.

## Needs approval

Approved by the maintainer on 2027-01-01, nothing else is needed:

| Name | Purpose | Default | Required |
|------|---------|---------|----------|
| `GEOCODING_API_KEY` | The Geoapify key; without it locations are plain text | none | no |
| `GEOCODING_DAILY_LIMIT` | Lookups and searches per day, together | `Limits.daily` | no |
| `GEOCODING_API_URL` | Address of the service; lets e2e use a fake | Geoapify's | no |

## Rollout

- **Migrations**: one. It drops `items.search_text`, adds it again and creates its index again, so it rewrites `items` under a lock, as 0009 and 0013 did; seconds at today's size. The down file restores the old column and drops both new columns with their data.
- **Env / config**: three optional variables for `api` and `worker` in Compose; `CHANGELOG.md` entry, not a deploy blocker. Without a key the feature is plain text.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order / flags**: the normal flow, no flag. An older web app ignores the new fields and never sends them, so it changes nothing.
- **Before the community import (go-list D3)**: this must be in production with a key, or those cards wait until it is.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Weak results for Hebrew or Greek streets | M / H | T001 measures it before the build; stop and ask if SC-002 fails |
| A wrong pin shown to visitors | L / M | Clear matches only; the mark in the editor; one tap to correct |
| Google changes its link formats | M / L | The parser answers nothing for what it doesn't know, and the card still gets a prompt or a text |
| Map links can't be read from the server (consent or bot pages) | M / M | The place is read from the address, not the page; T002 collects real links from the staging server |
| The service's limits or terms change | L / M | Daily limit; the client is one file; stored positions stay |
| The table rewrite holds a lock at deploy | L / L | Two earlier migrations did the same; run in the normal deploy window |
| The field makes the editor longer | H / L | It stands in the existing "Details" section, one row until used |

## Settle before starting

- [ ] Re-check D735–D760, ADR-105 and the migration number against main.
- [ ] A Geoapify key for the probe (T001) in the local `.env`, never committed.
- [ ] T001 passes SC-002, and T002's links are parsed.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| VIII: a member's hourly search limit can't be tuned by environment | The maintainer approved three env vars; this isn't one of them. The daily limit, which protects the service's quota, can be tuned | A fourth env var needs an approval and protects nothing the daily limit doesn't |
