# Implementation Plan: Similar cards

**Branch**: `075-similar-cards` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md) | **Roadmap**: not in `PLAN.md` yet; the close-out task adds it

**Input**: Feature specification from `/specs/075-similar-cards/spec.md`

## Summary

A reader resting on a card in Browse sees a "Similar" pill when the deck has closely related cards. It opens them in the same swiping view, and one Back returns to the same place. An open card's page lists them at its end. One new read route, `GET /items/{id}/similar`, finds the deck's nearest cards by the meaning vectors that search already stores, behind the same access filter. Nothing is stored and no model is called. The cut-off for "close enough" is measured on a labelled set before any screen work starts.

## Starting point

main @ `e3df7d8`, latest migration `0047_reader_language`. Builds on `repositories/search.repo.ts` (base filter, vector search), `services/items.service.ts` (`loadItem`), the Browse layers and stack (`apps/web/src/browse/`), and the card list cache (`api/query-keys.ts`, `api/item-lifecycle.ts`).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi`, Drizzle, pgvector, React + Vite + TanStack Router and Query. Nothing new.

**Storage**: PostgreSQL, read only. No migration.

**Testing**: Vitest unit, integration with Testcontainers, search evaluation, Playwright

**E2E tier**: full: a secondary journey. Losing it does not stop anyone signing in, reading, adding or publishing. The e2e stack has no embedding provider, so the spec answers the `/similar` request itself in the browser; the real selection is covered by integration tests and the evaluation.

**UI reference**: `browse/CategoryBanner.tsx` and `.browse__notice` for the pill's place, `browse/BrowseDock.tsx` for its surface; `browse/TopBar.tsx` for the similar view's bar; `browse/FullView.tsx` for layer and focus behaviour; `saved/SavedScreen.tsx` rows for the card page list.

**Past bugs**: `button-wrap` and `reaction-buttons-wrap` (pill and rows at 320 and 412 px, longest Hebrew), `second-link-renderer` (rows through `NavLink`), `racy-button-assertion` and `flaky-test` (the pill renders late: `findBy*`), `rtl-list-markers` (Hebrew row in an English page), `test-locale-and-date-language`.

**Target Platform**: Docker Compose behind Caddy; PWA on Android Chrome and iPhone Safari

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: SC-004; the API answer under 150 ms warm with a deck of 2,000 cards on the local stack

**Constraints**: web initial bundle ≤ 150 KB gzip (the similar view is part of the Browse chunk); no env var; no dependency

**Scale/Scope**: decks of tens to a few thousand cards; one small request per card a reader rests on, kept in memory for five minutes

## Constitution Check

_Gate checked before research and again after design: pass, with the two entries under Complexity Tracking._

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | `routes/items.ts` parses, `search.service.ts` decides, `search.repo.ts` holds the SQL |
| II. One source of truth for contracts | `SimilarResponse` in `@gobbit/shared` from the existing item schema; `pnpm api:openapi` |
| III. Invariants live in the database | No stored state |
| IV. Private by default | Search's base filter with the caller's role; item read 404s; route classified `deck`; nothing on public surfaces; the decision record names no reader |
| V. Tests at the right tier | Unit, int, evaluation and `@full` e2e; traceability below |
| VI. Lean, offline-first web | Suggestions are an enhancement that is absent offline; the card itself reads as today; no new chunk on the first load |
| VII. Simple, optional, deployable | No migration, env var, dependency, job or flag; silent without an embedding provider |
| VIII. Accountable by default | `items.similar`, see Accountability; no actor id, see Complexity Tracking |
| IX. Reuse before writing | See Pruned; base filter, item DTO, stack, dock, full view, layers, list cache, row classes and icon are reused |
| X. One UI system | Named siblings, tokens only, logical properties, existing icon; screenshots on every UI task |

### Pruned

| Considered | Why it is out |
|------------|---------------|
| A neighbours table, a job to fill it, a model that picks | Stored vectors and one query answer it (D776) |
| A second strictness rule or a re-ranker | Not before the evaluation shows that one cut-off fails (D777) |
| A "has similar" flag on list answers | Work for cards nobody rests on (D779) |
| A new service file | One method beside search, which already holds the model, the DTO mapper and the repo |
| Preloading the neighbours of the next card | SC-004 is met by asking on settle; measure first |
| Chains in Browse, a list step before the cards, a swipe gesture | Against FR-012 and FR-016 (D783) |
| A setting, a dismiss control, "not relevant" feedback | Not in the spec |
| Saving suggestions for offline use | Not in the spec (D784) |
| A shared row component with Saved | Second use, not third; the classes are shared |

## Decisions this plan pins down

Full reasoning in [research.md](research.md). ADR-107 records D776, D777 and D780.

| ID | Decision |
|----|----------|
| D776 | Nearest stored vectors in the same deck; no model call, nothing stored |
| D777 | One measured cut-off; the evaluation fails rather than skips; no value, no release |
| D778 | All exclusions are in the query, with search's access filter |
| D779 | A separate request per settled card |
| D780 | The decision record carries no reader and no card |
| D781 | A labelled pill directly above the action bar, in space that is already free |
| D782 | `similar` and `similar-full` are Browse layers over the mounted stack, showing the same stack component |
| D783 | No Similar button inside the similar view |
| D784 | Suggestions are one more card list in the cache, not persisted |
| D785 | Loading, offline, failed and empty all render nothing; an empty open view closes itself |
| D786 | The card page list comes last, in Saved's row style, keeping the page's `back` |
| D787 | One usage event with the place only |

## Design notes

- **Query**: inside a transaction with the same HNSW settings as `hybrid`. As in `vectorArm`, the subquery orders by distance alone and takes `SEARCH_ARM_TOP_N` candidates, so the index stays usable. Outside it: the distance cut-off, the final order with its tie-break, and the limit of `Similar.max`. The index scan may return rows slightly out of order, so a limit of five inside could drop a nearer card. The source vector is read in the database and never travels through the API process.
- **Stack reuse**: `BrowseStack` takes `end: BrowseEndProps | null`; null means no end page and no `writeBrowseReturn`. `StackCurrent` gains `settled`, true once the current card is the settled one; the lookup is enabled only then, for a published card that is not at the end page.
- **Which card the pill belongs to**: the query key holds the settled card's id, so a late answer for a card the reader left is never shown.
- **Similar view**: `browse/SimilarView.tsx` keeps the starting card's id from its first render, reads the same query, and renders its bar, `BrowseStack`, `BrowseDock`, a live region of its own (the one in the stage is inert) and, for `similar-full`, `FullView` without `onCategory`. It is mounted only with at least one suggestion; the stage is inert only while it is mounted or another layer is open.
- **Focus**: on opening, the suggestion's heading, as the stack does; on return, the pill, as `FullView` returns to its opener.
- **Cache**: `belongsTo` gets a `similar` case (a live published card stays, anything else leaves); position never changes on a patch. The empty-list copy excludes the kind, since nothing is ever written for it. `shouldPersistQuery` refuses it.
- **Pill label**: the phone rule that hides the label of `.button--icon` is overridden for the pill.

## Project Structure

### Documentation (this feature)

```text
specs/075-similar-cards/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md
├── contracts/similar-api.md
├── checklists/  tasks.md  review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/shared/src/search/constants.ts       # SIMILAR_MAX, SIMILAR_MAX_DISTANCE
packages/shared/src/search/                   # SimilarResponse schema
packages/shared/src/analytics/events.ts       # similar-opened, two channels
packages/db/test/fixtures/similar-cards.ts, similar-embeddings.json   # new: labelled set, vectors
apps/api/src/repositories/search.repo.ts      # similar()
apps/api/src/services/search.service.ts       # similar(), decision record
apps/api/src/routes/items.ts, access/route-scope.ts
apps/api/test/similar.int.test.ts, similar-eval.search.test.ts        # new
packages/api-client/                          # regenerated
apps/web/src/api/query-keys.ts, similar.ts (new), item-lifecycle.ts, persist.ts
apps/web/src/items/empty-copy.ts              # type only
apps/web/src/browse/browse-layer.ts, BrowseStack.tsx, BrowseScreen.tsx, FullView.tsx
apps/web/src/browse/SimilarView.tsx (new), browse-copy.ts, browse.css
apps/web/src/items/SimilarCards.tsx (new)     # card page list
apps/web/src/routes/i.$itemId.tsx
e2e/tests/full/similar-cards.spec.ts          # new
docs/design/browse-mode.md, search.md, web-pwa.md, docs/adr.md, docs/architecture.md, README.md, CLAUDE.md, PLAN.md
```

**Structure Decision**: no new package, folder or pattern.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001 same deck, at most `Similar.max`, best first, ties | repo | `similar.int.test.ts`, int |
| FR-002, FR-003, FR-004, SC-002 | cut-off | `similar-eval.search.test.ts`, search evaluation |
| FR-005, FR-007, SC-005 only what the caller can open, no trace | repo filter, `loadItem` | `similar.int.test.ts`, int (each role; private category, archived, deleted, proposed, unrevealed, other deck; 404s; identical empty answers) |
| FR-006 types | repo | `similar.int.test.ts`, int |
| FR-008 no outside call | service | `similar.int.test.ts`, int (an embedder that throws is never called) |
| FR-009, FR-010, SC-003 nothing for any reason | query options, screens | `BrowseScreen.test.tsx`, `SimilarCards.test.tsx`, unit (empty, error, pending, offline); `similar-cards.spec.ts`, e2e full |
| FR-011 pill on settle, no wrong card, hidden under hint, notice, end | screen | `BrowseScreen.test.tsx`, unit; screenshots |
| FR-012, FR-013, SC-001 jump and one Back | layers | `browse-layer.test.ts`, `SimilarView.test.tsx`, unit; `similar-cards.spec.ts`, e2e full |
| FR-014 remembered place | `end: null` | `SimilarView.test.tsx`, unit |
| FR-015 actions and full view | shared cache, layers | `item-lifecycle.test.ts`, `SimilarView.test.tsx`, unit; `similar-cards.spec.ts`, e2e full |
| FR-016 no chain | view | `SimilarView.test.tsx`, unit |
| FR-017 announcements, focus | live region | `SimilarView.test.tsx`, unit |
| FR-018, FR-019 list, `back` kept | page | `SimilarCards.test.tsx`, unit; `similar-cards.spec.ts`, e2e full |
| FR-020, FR-021 who and where | session, route class | `similar.int.test.ts`, int (401; own domain); `route-scope.test.ts`, unit |
| FR-022 both languages | typed copy | typecheck; `SimilarView.test.tsx`, unit (Hebrew) |
| FR-023 place only, consent | event cleaner | `events.test.ts`, `SimilarView.test.tsx`, `SimilarCards.test.tsx`, unit |
| FR-024 permission text | none needed | reviewed in D787; text read again against the final event in the analytics task |
| FR-025 record without the reader | service | `similar.int.test.ts`, int |
| SC-004 speed | query | measured, `implementation-notes.md` |
| SC-006 | usage event | read 30 days after release |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| Whether a card gets suggestions | `items.similar` | `SimilarDecision.outcome` · `SimilarDecision.reason` | `SimilarDecision.fields` | info | rate of `shown`; count of `none` by reason in the logs | No page: nothing breaks for the reader. Review when `not_indexed` passes 20% of a day's lookups, which means the embed job is behind | `similar.int.test.ts` |

Failures are counted by the route's error metrics. `gobbit_decisions_total` counts the event by outcome without new code.

## Rollout

One deploy, no order between API and web: an older web never asks, and a newer web against an older API gets a 404 and shows nothing. Rolling back the images is enough.

## Risks

| Risk | Answer |
|------|--------|
| No single cut-off separates an accountant from a locksmith | Measured first, before any screen work; if it fails, stop and take the distances to the maintainer |
| The labelled set is small and invented, real decks differ | Check by hand on the staging community deck before production (close-out task) |
| The evaluation needs a provider key once | Without one the calibration task is blocked, and so is everything after it |
| `EMBEDDING_MODEL` is changed later: distances of another model mean something else | The constant's comment, `README.md` and search.md say to run the calibration again with the change |
| The pill covers text in the middle of a tall card | As the action bar does today; clear at the end of the card, checked by screenshot |

## Complexity Tracking

| Departure | Why needed | Simpler alternative rejected because |
|-----------|------------|--------------------------------------|
| VIII: the cut-off and the number of suggestions are code constants, not env vars | VII asks for approval of every env var, and a cut-off changed without the evaluation would break FR-004 | An env var lets an operator ship an unmeasured value |
| VIII: `items.similar` has no actor id | With it, operator logs would list each card a person rested on in Browse, also for people who refused usage statistics (IV) | Logging the actor as other events do creates a reading history; logging nothing hides why suggestions are missing |
