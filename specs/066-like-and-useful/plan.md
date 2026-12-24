# Implementation Plan: Like and useful

**Branch**: `066-like-and-useful` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 14 item 1, `community-go-list.md` Track F

**Input**: Feature specification from `/specs/066-like-and-useful/spec.md`

## Summary

Members of shared and communal decks can give a card a "like" and a "useful", take them back, and see both totals. One new table holds one row per member, card and kind. The existing item DTO mapper adds an optional `reactions` field to eligible cards only, so "the field is there" is the single eligibility rule for the write route and the web. Two idempotent routes add and remove a reaction. The web draws one row of two labelled toggle buttons inside the shared `Card` frame. Nothing public changes.

## Starting point

main @ `7251153`, latest migration `0042_card_reports`, deployed. 064 (reports) is merged. 063 and 065 are not, and either may take the next migration number, D-numbers or ADR first; their reservations end at D658 and ADR-098. Builds on `favorites` (table, routes, optimistic cache), `services/item-dtos.ts` (one batched mapper for items, review and search) and `cards/Card.tsx` (one frame for list, Browse, full view, search and card page).

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi`, Drizzle, React + Vite + TanStack Query. Nothing new.

**Storage**: PostgreSQL; one new table `item_reactions`

**Testing**: Vitest unit, integration with Testcontainers, Playwright

**E2E tier**: full: a secondary journey. Losing it does not stop anyone signing in, reading, adding or publishing, so it doesn't earn a place in the 5-minute smoke run.

**UI reference**: `ui/FavoriteButton.tsx` for the pressed state and `cards/CardSourceLink.tsx` / `.card__clamp-toggle` in `styles.css` for a labelled button inside a card that keeps its words on phones.

**Past bugs**: `2026-12-16-racy-button-assertion` (await each button with `findByRole`, since it can render after the card's heading).

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome

**Project Type**: pnpm monorepo: API + worker, PWA, shared packages

**Performance Goals**: one extra indexed, batched query per page of cards (SC-004: under 50 ms for 20 cards); no query per card

**Constraints**: web initial bundle ≤ 150 KB gzip; no env var; no dependency

**Scale/Scope**: tens to hundreds of reactions per card, hundreds to low thousands of cards per deck

## Constitution Check

_Gate checked before research and again after design: pass, no violations._

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | `routes/reactions.ts` parses, `reactions.service.ts` rules, `reactions.repo.ts` SQL. Access goes through the existing member read (`items.service.get`), so unseen cards are the same 404. |
| II. One source of truth for contracts | Kinds and schemas in `@gobbit/shared/reactions`; `pnpm api:openapi` |
| III. Invariants live in the database | Primary key (item, user, kind) makes duplicates impossible; the kind is an enum; cascades remove rows. Generated migration plus hand-written down file, round-trip tested. |
| IV. Private by default | The field is attached only on member paths. `toPublicItem` is an allow-list and is not touched; a test proves the absence. Identities never leave the repository. |
| V. Tests at the right tier | Unit, int and one `@full` spec; traceability below |
| VI. Lean, offline-first web | Two buttons, two icon paths, one small mutation hook. Totals are read from the persisted query cache. Subpath import of types only. |
| VII. Simple, optional, deployable | No env var, dependency, job or flag |
| VIII. Accountable by default | `reaction.set` decision event (Accountability table) |
| IX. Reuse before writing | See Pruned; the mapper, item read, card frame, `Button` and page-patching helpers are reused |
| X. One UI system | `Button` from `ui/buttons`, tokens only, logical properties; screenshots on the UI task |

### Pruned

| Considered | Why it is out |
|------------|---------------|
| Counter columns on `items` | They can drift and would touch the card row; the totals are one grouped query |
| A new permission `item.react` | Every member role may react; reading the card is the permission, as for reports (064) |
| A rate limit | The primary key caps a member at two rows per card; volume is watched instead (D664) |
| A `ReactionButton` primitive | `Button` gains `pressed` and `count`; a second component would copy it |
| A "who reacted" endpoint, a curator view, a deck switch, sorting | Not in the spec |
| Live updates and public totals | Not in the spec; both can be added without changing stored data |

## Decisions this plan pins down

Full reasoning in [research.md](research.md).

| ID | Decision | ADR? |
|----|----------|------|
| D659 | Members only, on shared and communal decks, any role; never on public surfaces | ADR-099 |
| D660 | Own table `item_reactions`, one row per member, card and kind; totals derived, never stored | ADR-099 |
| D661 | Optional `reactions` on the item DTO is the one eligibility rule | ADR-099 |
| D662 | `PUT` / `DELETE /items/{id}/reactions/{kind}`, idempotent, answering that kind's new state | no |
| D663 | Totals only: no names to anyone in the app; reactions outlive membership and go with the account | ADR-099 |
| D664 | No limit; a decision event per real change, watched for volume | no |
| D665 | A row of two labelled toggles inside `Card`, above the action bar; `Button` gains `pressed` and `count` | no |
| D666 | Optimistic patch per kind, including search results; presses ignored while saving; blocked with a reason offline | no |
| D667 | Listed in the account export; erased with the account; out of the deck export, activity log, search and notifications | no |

## Project Structure

### Documentation (this feature)

```text
specs/066-like-and-useful/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md
├── contracts/reactions-api.md
├── checklists/  tasks.md  review-log.md  READY.md
└── implementation-notes.md   # during /speckit-implement
```

### Source Code (repository root)

```text
packages/shared/src/reactions/index.ts            # new: kinds, schemas (subpath export)
packages/shared/src/schemas/item.ts               # optional `reactions`
packages/shared/src/account-export.ts             # `reactions` list
packages/db/src/schema/item-reactions.ts          # new table
packages/db/migrations/00NN_item_reactions.sql    # + down/
apps/api/src/repositories/reactions.repo.ts       # new: add, remove, statesFor
apps/api/src/services/reactions.service.ts        # new: set
apps/api/src/services/reactions.events.ts         # new: decision event types
apps/api/src/routes/reactions.ts                  # new
apps/api/src/services/item-dtos.ts, lib/mappers.ts, services/items.service.ts, services/index.ts
apps/api/src/app.ts, access/route-scope.ts, privacy/personal-data.ts
apps/api/src/repositories/account-export.repo.ts, services/export.service.ts
apps/web/src/api/reactions.ts                     # new: useSetReaction
apps/web/src/api/favorite-cache.ts                # patchItemInPages
apps/web/src/cards/CardReactions.tsx              # new
apps/web/src/cards/Card.tsx, card-copy.ts, ui/buttons/Button.tsx, ui/icons/icon-paths.ts, styles.css
e2e/tests/full/reactions.spec.ts                  # new
```

**Structure Decision**: follows favorites and reports file for file. No package or folder pattern is new.

## Invariant → test traceability

| Invariant / rule | Enforced in | Test (file, tier) |
|------------------|-------------|-------------------|
| FR-001 every role, both kinds, shared and communal | service through member read | `reactions.int.test.ts`, int |
| FR-002 one per kind; repeats change nothing; concurrent adds count once | DB primary key, `ON CONFLICT DO NOTHING` | `item-reactions.int.test.ts` (db), `reactions.int.test.ts`, int |
| FR-003 only one's own | repo always filters by the caller | `reactions.int.test.ts`, int |
| FR-004 ineligible card, or a deck this session can't reach → same 404 as reading | mapper rule + service; `authorize()` | `reactions.int.test.ts`, int; `item-dtos.test.ts`, unit |
| FR-005 two kinds only, never below zero | DB enum; count of rows | `item-reactions.int.test.ts` (db), int |
| FR-006 totals and own state on item, list and search | mapper | `reactions.int.test.ts`, int |
| FR-006, FR-007, FR-010 row on each surface, no zero, names and pressed state, HE | UI | `CardReactions.test.tsx`, `buttons.test.tsx`, unit; `reactions.spec.ts`, e2e full |
| FR-008 no identities in any answer | mapper shape (strict schema) | `reactions.int.test.ts`, int |
| FR-009 nothing public | `toPublicItem` allow-list, public pages, share page | `public-dtos.test.ts`, unit; `reactions.int.test.ts`, int |
| FR-011 optimistic, roll back per kind, offline | web hook | `reactions.test.ts`, `CardReactions.test.tsx`, unit |
| FR-012 card row, order, activity log, deck export unchanged | no write outside the table | `reactions.int.test.ts`, int |
| FR-013 lifecycle | rows untouched; cascade on hard delete | `reactions.int.test.ts`, `item-reactions.int.test.ts` (db), int |
| FR-014 leave, close, erase | no membership join; cascade on user | `reactions.int.test.ts`, `account-erasure.int.test.ts`, int |
| FR-015 account export | export repo | `account-export.int.test.ts`, int |
| FR-016 decision event | service | `reactions.service.test.ts`, unit |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched (instance / aggregate / rate) | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------------------------------------|---------------------------|------|
| A member adds or removes a reaction | `reaction.set` | accepted · added, removed; refused · not_found | requestId, actorId, deckId (accepted only), itemId, kind (enum) | info | aggregate by actorId; refusal rate | > 300 events by one actorId in 1 h; refused > 20% of outcomes over 1 h with ≥ 50 events | `reactions.service.test.ts`, unit |

A repeat that changes nothing makes no decision and records nothing. A malformed kind or card id is ordinary request validation (400), so only well-formed ids reach the log.

**Operator controls**: none. There is no limit to tune. The thresholds are recorded here and in `docs/design/card-lifecycle.md` until K3 turns them into alerts.

## Needs approval

Nothing: no env var, dependency or external service.

## Rollout

- **Migrations**: `00NN_item_reactions` (next free number at implementation). One table, one enum, one index. Reversible with the down file, which drops the reactions. No backfill.
- **Env / config**: none.
- **API client**: yes, `pnpm api:openapi`.
- **Deploy order / flags**: the normal flow. An app version from before this feature ignores the new field.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| The row makes Browse cards taller | M / L | One 44 px row; checked in the phone screenshots against the sibling |
| Like is taken for Favorite | M / L | Different icon and position, and the word is always visible |
| Members-only turns out too narrow for a public deck | L / L | Public totals and visitor reactions can be added later on the same table |
| In a two-member deck a total reveals who reacted | M / L | Accepted in the spec; nothing shows a name |

## Settle before starting

- [ ] Take the next free migration number, and re-check D659–D667 and ADR-099 against main.
