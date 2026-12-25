# Implementation Plan: Saved cards

**Branch**: `067-saved-cards` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 14 item 4, `community-go-list.md` Track F

**Input**: Feature specification from `/specs/067-saved-cards/spec.md`

## Summary

A member gets one page, `/saved`, that lists every card they have favorited, liked or marked useful in any deck they can read, latest mark first, with four filters. One new read route, `GET /me/saved`, joins the marks that already exist (`favorites` and `item_reactions`), applies the same access rules as a deck read, and pages by cursor. Nothing new is stored. The web adds the page, a menu entry in the bottom bar, a checked way back from a card, and a clearer offline sentence.

## Starting point

main @ `74bd33a`, latest migration `0044_item_reactions`. 066 (likes and useful) is merged. Builds on the access helpers in `access/visibility.ts`, the cross-deck read in `services/pending.service.ts`, the shared cursor helpers, the Notifications page, and the custom domain hand-off (`apps/web/src/app/handoff.ts`).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi`, Drizzle, React + Vite + TanStack Router and Query. Nothing new.

**Storage**: PostgreSQL, read only. No migration.

**Testing**: Vitest unit, integration with Testcontainers, Playwright

**E2E tier**: full: a secondary journey. Losing it does not stop anyone signing in, reading, adding or publishing.

**UI reference**: `notifications/NotificationsScreen.tsx` with `notifications.css` for the page, list, rows and offline note; the chips of `admin/WaitlistScreen.tsx` for the filters; `items/ItemList.tsx` for loading more; `items/empty-copy.ts` for the empty text; the entries of `app/deck-menu-actions.ts` for the menu.

**Past bugs**: `reaction-buttons-wrap` (screenshot the longest content at phone width: a row with three labels, a long Hebrew title and a long deck name), `racy-button-assertion` (await late elements), `rtl-list-markers` (check a Hebrew row inside the English page).

**Target Platform**: Docker Compose behind Caddy; PWA on Android Chrome and iPhone Safari

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: first screen under 1 s with 10 decks and 1,000 marked cards (SC-002); the API answer under 200 ms warm on the local stack

**Constraints**: web initial bundle ≤ 150 KB gzip (the page is its own route chunk; types only from the zod module); no env var; no dependency

**Scale/Scope**: up to a few dozen decks and a few thousand marks per member

## Constitution Check

_Gate checked before research and again after design: pass, no violations._

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | `routes/saved.ts` parses, `saved.service.ts` decides which decks count, `saved.repo.ts` holds the SQL |
| II. One source of truth for contracts | Labels and schemas in `@gobbit/shared/saved`, built from the existing deck, card type and reaction schemas; `pnpm api:openapi` |
| III. Invariants live in the database | No new stored state. One row per mark is already a primary key in both tables. |
| IV. Private by default | The caller's marks only; access checked in the query with the same helpers as a deck read; a strict DTO; route classified `scoped-ok`; absent from every public surface |
| V. Tests at the right tier | Unit, int and `@full` e2e; traceability below |
| VI. Lean, offline-first web | Own route chunk, persisted query cache, page English and names isolated |
| VII. Simple, optional, deployable | No migration, env var, dependency, job or flag |
| VIII. Accountable by default | No decision is made, so no event; see Accountability |
| IX. Reuse before writing | See Pruned; access helpers, cursor, deck DTO, hand-off, chips, list and row classes are reused |
| X. One UI system | Named siblings, tokens only, logical properties, no new icon; screenshots on every UI task |

### Pruned

| Considered | Why it is out |
|------------|---------------|
| A merged marks table, or a stored Saved list | The marks exist and one query reads them (D668) |
| An ADR | No durable or cross-cutting decision; the D numbers are enough |
| A total, or counts on the filters | Not in the spec, and a count could reveal hidden cards |
| Working out a filter offline from All | Only right when All is fully loaded (D674) |
| Optimistic changes to the Saved lists | A refetch when shown meets FR-015 |
| A bookmark icon, a filter-chip component, a row component shared with Notifications | The star exists; the chip class is enough; second use, not third |
| Removing repeated rows across pages | A repeat needs a mark change between two page loads, and the refetch on show corrects it |
| Deck filter, search, sorting, marking from the list | Out of scope in the spec |

## Decisions this plan pins down

Full reasoning in [research.md](research.md). None needs an ADR.

| ID | Decision |
|----|----------|
| D668 | Saved is read from `favorites` and `item_reactions`; nothing is stored |
| D669 | Access is checked in the query, before paging, with the deck read's helpers; no decks means an early empty page |
| D670 | Order by latest mark, or by that label's date under a filter; cursor paging; no total |
| D671 | One route, `GET /me/saved`, whose rows carry the few deck fields they need |
| D672 | A card opened from Saved gets a checked `back` value limited to `/saved`, used by the back control and after archive or delete |
| D673 | Custom domain decks open through the existing hand-off, from a real link |
| D674 | One persisted query per filter, refetched when shown and invalidated when a mark change or a card's archive, restore, delete or undelete settles |
| D675 | Page after Notifications, chips after the waitlist screen, menu entry with the star after Settings |
| D676 | Offline notices say "stored on this device" |

## Project Structure

### Documentation (this feature)

```text
specs/067-saved-cards/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md
├── contracts/saved-api.md
├── checklists/  tasks.md  review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/shared/src/saved/index.ts            # new: labels, schemas (subpath export)
packages/shared/package.json                  # `./saved`
apps/api/src/repositories/saved.repo.ts       # new: one query
apps/api/src/services/saved.service.ts        # new: list
apps/api/src/routes/saved.ts                  # new: GET /me/saved
apps/api/src/app.ts, services/index.ts, access/route-scope.ts
packages/api-client/                          # regenerated
apps/web/src/api/saved.ts, query-keys.ts      # new query; key
apps/web/src/api/favorites.ts, reactions.ts, item-lifecycle.ts   # invalidate Saved when a change settles
apps/web/src/saved/SavedScreen.tsx, saved-search.ts, saved.css # new
apps/web/src/routes/saved.tsx                 # new; routeTree.gen.ts regenerated
apps/web/src/routes/i.$itemId.tsx, app/back-target.ts   # checked `back`
apps/web/src/app/deck-menu-actions.ts, host.ts
apps/web/src/i18n/reader-frame.ts, analytics/catalogue.ts   # route lists
apps/web/src/ui/ui-copy.ts                    # offline sentence
e2e/tests/full/saved.spec.ts                  # new
e2e/tests/full/custom-domain-handoff.spec.ts, custom-domain-install.spec.ts
```

**Structure Decision**: follows pending drafts (API) and Notifications (web). No package or folder pattern is new.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001, FR-002, SC-004 all decks, each card once, all own labels | repo grouping | `saved.int.test.ts`, int |
| FR-003 order for All and per filter, ties | repo | `saved.int.test.ts`, int |
| FR-004 every card reachable across pages, also with equal dates | cursor | `saved.int.test.ts`, int; `SavedScreen.test.tsx`, unit |
| FR-005 back to Saved with the filter, also after archive or delete; other values refused | `CardSearch.back`, back target | `saved-search.test.ts`, `back-target.test.ts`, unit; `saved.spec.ts`, e2e full |
| FR-006 menu entry, EN and HE | deck menu | `deck-menu-actions.test.ts`, unit |
| FR-007 filters, order, default, address | route search, screen | `SavedScreen.test.tsx`, unit; `saved.spec.ts`, e2e full |
| FR-008, FR-009 fixed labels, no new way to mark | no write route | `route-scope.test.ts`, unit (`GET /me/saved` is the only new route) |
| FR-010 empty text per filter | screen | `SavedScreen.test.tsx`, unit |
| FR-011, FR-012, SC-003 only readable cards, no trace | service + repo | `saved.int.test.ts`, int (left deck, hidden category, archived, deleted, proposed, unrevealed, no decks) |
| FR-013 the caller's only; 401 signed out; nothing public | repo filter, session; public code is not touched | `saved.int.test.ts`, int; `route-scope.test.ts`, unit (the route is not a public one) |
| FR-014 custom domain reach, opening, fallback | service scope, hand-off link | `saved.int.test.ts`, int; `SavedScreen.test.tsx`, unit; `custom-domain-handoff.spec.ts`, e2e full |
| FR-015 fresh after a mark change, archive, delete or Undo | query options, mark hooks, shared lifecycle refresh | `SavedScreen.test.tsx`, `favorites.test.ts`, `reactions.test.ts`, `item-lifecycle.test.ts`, unit; `saved.spec.ts`, e2e full |
| FR-016 offline: last loaded, or needs a connection | persisted cache, screen | `SavedScreen.test.tsx`, unit; `saved.spec.ts`, e2e full |
| FR-017 offline wording | shared copy | `StatusViews.test.tsx`, unit; `custom-domain-install.spec.ts`, e2e full |
| SC-001, SC-005 taps, keyboard, 360 px | screen | `saved.spec.ts`, e2e full |
| SC-002 speed | query | measured, `implementation-notes.md` |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| None | None | None | None | None | None | None | None |

Saved is a read of the member's own marks. Leaving out a card the member can't read is the same access rule as a deck read, which records nothing. Marking and unmarking keep their events. The route's rate, errors and duration are already counted per route pattern.

**Operator controls**: none. There is no limit to tune.

## Needs approval

Nothing: no env var, dependency or external service.

## Rollout

- **Migrations**: none.
- **Env / config**: none.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order / flags**: the normal flow. During a deploy, a new app against an old API gets a 404 on Saved and shows the usual error with a retry.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Saved and a deck read disagree about access | L / H | Same helpers in one query; an int test per access case |
| "Saved" is taken for a fourth way to mark | M / L | The empty text and row labels use the names people already press |
| The query is slow for a heavy member | L / M | It starts from the member's own marks; measured at SC-002 size |
| The menu gets long on small phones | L / L | Checked in the phone screenshots |

## Settle before starting

- [ ] Re-check D668–D676 against main.
