# Implementation Plan: Last checked date

**Branch**: `069-last-checked` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 10 item 1, `community-go-list.md` E4

**Input**: Feature specification from `/specs/069-last-checked/spec.md`

## Summary

Cards get one nullable date, "last checked". An import can set it from an "as of" month, and a publisher renews it with "Still correct". Members and public visitors see it as month and year. Publishers get "Cards to check", a view built like "Links to check", worked out on each read from the check date or, when empty, the publish date.

## Starting point

main @ `401c5326`, latest migration `0044_item_reactions`. 067 (Saved) is merged. Builds on the "Links to check" flag, view and card action (`docs/design/links.md`), the shared import parser (`docs/design/ingestion.md`), the merge patch in `review/review-helpers.ts`, and the public page renderer.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi`, Drizzle, React + Vite + TanStack Router and Query. Nothing new.

**Storage**: PostgreSQL, one new nullable column on `items`

**Testing**: Vitest unit, integration with Testcontainers, Playwright

**E2E tier**: full: a secondary journey. Losing it does not stop anyone signing in, reading, adding or publishing.

**UI reference**: `routes/d.$slug.links.tsx` for the list; the "Links to check" entry of `ui/deck-views.ts` for the menu; the "Check again" action in `cards/CardActionBar.tsx` for "Still correct"; the time lines of `browse/sections/CardSource.tsx` for the full view; the muted footer text of `cards/Card.tsx` for the line on the card; the muted lines of `public/render-item.ts` for the public page.

**Past bugs**: `reaction-buttons-wrap` (screenshot the longest content at phone width: a card with every footer item, the check line and "Still correct" on the bar), `racy-button-assertion` (await late elements), `rtl-list-markers` (check the Hebrew line and public page).

**Target Platform**: Docker Compose behind Caddy; PWA on Android Chrome and iPhone Safari

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: no target of its own. The list is the plain card list of one deck with one more condition, read in pages

**Constraints**: web initial bundle ≤ 150 KB gzip (the shared module is zod-free and small); no env var; no dependency

**Scale/Scope**: hundreds to low thousands of cards per deck

## Constitution Check

_Gate checked before research and again after design: pass, one justified exception (VIII)._

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | The route parses, `items.service` decides right, state and type, `items.repo` holds the query |
| II. One source of truth for contracts | Fields and the flag in `@gobbit/shared`; the due rule in one shared module; `pnpm api:openapi` |
| III. Invariants live in the database | Generated migration and a down file. No CHECK: the value comes only from the server's clock or a checked month |
| IV. Private by default | `item.publish` on the server for the mark and the list; visible categories only; the public answer gains the date and nothing else; route classified `deck` |
| V. Tests at the right tier | Unit, int and `@full` e2e; traceability below |
| VI. Lean, offline-first web | Subpath import, no zod; the list uses the persisted card list cache |
| VII. Simple, optional, deployable | No env var, dependency, job, model call or flag |
| VIII. Accountable by default | Each mark writes an activity row in the same transaction. **Exception**: the six months are a code constant, not an env var (the request says so; same as report and survey limits); changing it is a code change and a deploy |
| IX. Reuse before writing | See Pruned; flag, view, action, log kind, import path, merge patch and purge are reused |
| X. One UI system | Named siblings, tokens only, logical properties, the existing check icon; screenshots on every UI task |

### Pruned

| Considered | Why it is out |
|------------|---------------|
| A table or history of checks | The activity log already says who and when (D687) |
| An index for the list | Decks are small and the query starts from the deck |
| A new activity kind, a new permission | The existing ones fit (D690, D691) |
| A `checkDue` field on the card | The web works it out from two dates it has (D689) |
| A rate limit on "Still correct" | At most one write per card and day |
| Undo, choosing a date, marking many at once, a count or badge | Out of scope in the spec |
| Optimistic change of the card | The answer refreshes the card and the lists |
| An ADR | No durable or cross-cutting decision |
| The date in the personal data export | The export has no publish date either, and the date is about the card, not the person |

## Decisions this plan pins down

Full reasoning in [research.md](research.md). None needs an ADR.

| ID | Decision |
|----|----------|
| D687 | One nullable column on `items`, outside the `updated_at` trigger; no backfill, no index |
| D688 | Shown as month and year in UTC through one formatter |
| D689 | One zod-free shared module decides what is due, for the query and the button |
| D690 | `POST /items/{id}/still-correct` with `item.publish`; a repeat on the same UTC day writes nothing |
| D691 | Logged as the existing `updated` kind with the field `lastCheckedAt` |
| D692 | The list is `flag=to-check` on the card list, paged by date and id |
| D693 | Import takes `as-of` per card as a month; the server makes the date; a merge copies it when present and the card can be checked |
| D694 | Six months is a code constant |
| D695 | Own line on the card; "Still correct" on the bar only when due |

## Project Structure

### Documentation (this feature)

```text
specs/069-last-checked/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md
├── contracts/last-checked-api.md
├── checklists/  tasks.md  review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/db/src/schema/items.ts, migrations/0045_*.sql, migrations/down/0045_*.down.sql
packages/shared/src/last-checked/index.ts       # new; `./last-checked` in package.json
packages/shared/src/schemas/{item,public,import}.ts, events/constants.ts
packages/shared/src/import/{constants,note-row,parse-sections,parse-csv,to-draft}.ts
apps/api/scripts/lib/import-notes-cli.ts        # usage text; api.http
apps/api/src/lib/mappers.ts, services/public-dtos.ts, events/diff-fields.ts
apps/api/src/repositories/items.repo.ts         # create, update patch, listToCheck
apps/api/src/services/items.service.ts          # markStillCorrect, list dispatch
apps/api/src/routes/items.ts, access/route-scope.ts
apps/api/src/ingest/{import-rows,propose}.ts, services/ingest.service.ts
apps/api/src/review/review-helpers.ts
apps/api/src/public/{render-item,page-copy}.ts
packages/api-client/                            # regenerated
apps/web/src/cards/{Card,CardActionBar}.tsx, card-copy.ts
apps/web/src/browse/sections/CardSource.tsx     # and its copy
apps/web/src/api/still-correct.ts               # new mutation
apps/web/src/api/{query-keys,item-lifecycle}.ts, items/{items-copy,empty-copy}.ts
apps/web/src/routes/d.$slug.to-check.tsx        # new; routeTree.gen.ts regenerated
apps/web/src/ui/{chip-order,deck-views}.ts, deck-header/DeckHeader.tsx
apps/web/src/events/event-copy.ts, analytics/catalogue.ts, i18n/reader-frame.ts
apps/web/src/import/ImportPreviewRow.tsx, editor/EditorPreview.tsx, test/fixtures.ts
e2e/tests/full/last-checked.spec.ts             # new
```

**Structure Decision**: every piece sits next to its "Links to check" or import sibling. One new shared subpath, because the API, the public page and the web need the same rule and format.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001, SC-005 separate, empty for existing cards | migration | migration round trip, `last-checked.int.test.ts`, int |
| FR-002, SC-002, SC-004, SC-006 month in UTC, nothing when empty | shared formatter, card, full view, public page | `last-checked/index.test.ts`, `Card.test.tsx`, `CardSource.test.tsx`, `render-item.test.ts`, unit; `last-checked.spec.ts`, e2e full |
| FR-003 no other route sets it | schemas, service | `last-checked.int.test.ts`, int (create, edit, share, archive, restore, delete, undelete, publish) |
| FR-004 `item.publish` only, server time | service | `last-checked.int.test.ts`, int (every role) |
| FR-005 types and states refused | service, action bar | `last-checked.int.test.ts`, int; `CardActionBar.test.tsx`, unit |
| FR-006 not "Edited", publish date kept | trigger column list | `last-checked.int.test.ts`, int |
| FR-007 one log row in the same step; same-day repeat silent, also when two press at once | service + locked row in the repo transaction | `last-checked.int.test.ts`, int |
| FR-008, FR-009 month per card, bad months refused twice | parser, schema | `parse-sections.test.ts`, `parse-notes.test.ts`, `schemas/import.test.ts`, `preview-rows.test.ts` (an edit keeps the error), unit; `last-checked.int.test.ts`, int |
| FR-010, FR-011 travels with the proposal, merge rule | propose, publish, merge patch | `last-checked.int.test.ts`, int |
| FR-012 offered to publishers, refused to others | view menu, service | `deck-views.test.ts`, unit; `last-checked.int.test.ts`, int |
| FR-013, SC-003 exact membership and order | shared cut-off, repo | `last-checked/index.test.ts`, unit; `last-checked.int.test.ts`, int |
| FR-014 paging while cards leave | repo cursor | `last-checked.int.test.ts`, int |
| FR-015, SC-001 leaves without reload; empty text | mutation, cached list rule, empty copy | `still-correct.test.ts`, `item-lifecycle.test.ts`, unit; `last-checked.spec.ts`, e2e full |
| FR-016 no count or notification | nothing built | `deck-views.test.ts`, unit (the entry has only a label) |
| FR-017 public shows only the date | public DTO | `last-checked.int.test.ts`, int (exact keys) |
| FR-018 public page fresh | purge after commit | `last-checked.int.test.ts`, int (purge called) |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| A card is marked as still correct | `item_events` row, kind `updated`, same transaction | done; a same-day repeat changes nothing and records nothing | item, deck, actor, `changes: ['lastCheckedAt']` | audit row | instance: the deck's activity log | none: a member's own action | `last-checked.int.test.ts`, int |
| An import row with a bad month is refused | existing import decision event | refused · `invalid_row` | as today | as today | aggregate by reason, as today | as today | `last-checked.int.test.ts`, int |
| A mark or the list is refused for lack of right | none beyond the request log, as for every permission refusal | 403 | request id | as today | request metrics by route and status class | as today | `last-checked.int.test.ts`, int |

A card appearing in "Cards to check" is a view of two dates and decides nothing about a person.

**Operator controls**: none. Six months is a code constant (D694).

## Needs approval

Nothing: no env var, dependency or external service.

## Rollout

- **Migrations**: `0045`, one nullable column; reversible (the down file drops the column and its dates). No backfill, no table rewrite.
- **Env / config**: none.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order / flags**: the normal flow. The new app against an old API finds no date and shows nothing. An older command-line import has no `as-of` and works as before.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| The list is long on the first day in an old deck | H / L | Expected (spec); no count or badge; oldest first; flagged in READY |
| Readers take "last checked" for a guarantee | L / M | The line says when, never "verified" |
| A notes file already has a line `as of: …` as text | L / L | Only among the fields under a heading; the preview shows the row's error or month |
| The extra line makes cards taller or overflows | M / L | Only when set; phone screenshots with the fullest card, EN and HE |

## Settle before starting

- [ ] Re-check D687–D695 and migration number `0045` against main.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| VIII: the six months can't be tuned by environment | The request asks for a code constant and no env var | An env var is not simpler, and is excluded |
