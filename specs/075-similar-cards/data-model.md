# Data model: Similar cards

Nothing is stored. No migration, and no change to a table. This file is the only place that states the constraints below; plan, contract and tasks refer to them by name.

## Similar (API and shared)

| Field | Constraint |
|-------|------------|
| `Similar.data` | `SimilarResponse = { data: Item[] }`, 0 to `SIMILAR_MAX` items, nearest first, ties by id descending. Items are the same DTO as `GET /items/{id}`. No total, distance or reason. |
| `Similar.max` | `SIMILAR_MAX = 5`, in `@gobbit/shared/search` |
| `Similar.maxDistance` | `SIMILAR_MAX_DISTANCE`, cosine distance, inclusive, in `@gobbit/shared/search`. Greater than 0 and less than 1. Its released value comes only from the evaluation (`SimilarEval.gate`) and its comment names the run and the embedding model; until that run it holds a marked placeholder, which must not be merged. It is valid only for that model. |
| `Similar.excludedTypes` | `reminder`, `event`, `survey` |
| `Similar.source` | A card the caller can read (`item.read`, including the reveal rule). Published, with a stored vector of the current embedding model; otherwise `data` is empty. |
| `Similar.eligible` | Same deck as the source; published; not deleted; in a category visible to the caller's role; revealed; vector of the same model; not the source; type not in `Similar.excludedTypes`; distance within `Similar.maxDistance` |

## Decision record

| Field | Constraint |
|-------|------------|
| `SimilarDecision.event` | `items.similar` |
| `SimilarDecision.outcome` | `shown` or `none` |
| `SimilarDecision.reason` | Only with `none`: `none_close`, `not_indexed` (no vector of the current model), `not_published`, `search_off` (no embedding model configured). Checked in the order `search_off`, `not_published`, `not_indexed`, `none_close`. |
| `SimilarDecision.fields` | `requestId`, `deckId`. Never the actor, the source card, the suggestions or a distance. |

## Evaluation set

`packages/db/test/fixtures/similar-cards.ts`, invented content only, no real person or business.

| Field | Constraint |
|-------|------------|
| `SimilarEval.cards` | At least 30 cards, English and Hebrew, all in one deck. Must include two lawyers, an accountant, a baker and a locksmith in one category; at least four relocation cards; a Hebrew lawyer; at least five cards with no close relative. |
| `SimilarEval.labels` | Per source card: `related` and `unacceptable`, lists of card keys with no overlap. Any other card is neutral, and counts as not related when suggested. Labels are written before the first run and are not changed to fit a result. |
| `SimilarEval.gate` | SC-002: related ÷ suggested ≥ 0.9 over all sources; no `unacceptable` card suggested; of the sources with a non-empty `related`, ≥ 0.8 get at least one suggestion. Missing vectors fail the run. |

## Web

| Field | Constraint |
|-------|------------|
| `SimilarFilter` | `{ kind: 'similar'; itemId: string }`, a member of `ItemFilter`; key `['items', deckSlug, SimilarFilter]`; value in the list shape with one page and `nextCursor: null`; never persisted |
| `BrowseLayer` | adds `similar` (over Browse) and `similar-full` (over `similar`) |
| `SimilarEvent` | name `similar-opened`, `channel` `browse` or `card-page`; every other property is dropped |

### Similar view states

| From | Event | To |
|------|-------|----|
| Browse | pill activated (suggestions loaded) | `similar`, first suggestion |
| `similar` | swipe, keys, dock | `similar`, no history entry |
| `similar` | Back, on-screen back, Escape | Browse, starting card |
| `similar` | full view | `similar-full` |
| `similar-full` | Back, close, Escape | `similar`, same suggestion |
| `similar` | last suggestion removed, or the lookup ended with nothing | Browse, starting card |
| `similar`, reloaded | lookup gives suggestions | `similar`, first suggestion |
