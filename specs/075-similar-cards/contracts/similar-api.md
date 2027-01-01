# Contract: Similar cards

## `GET /items/{id}/similar`

Cards like this one, for this caller. Route class `deck`: on a deck's own domain it answers only for that deck's cards. Constraints: [data-model.md](../data-model.md).

| Status | When | Body |
|--------|------|------|
| 200 | The caller can read the card, also when there is nothing to suggest | `Similar.data` |
| 400 | `id` is not a UUID | problem |
| 401 | No valid session | problem |
| 404 | The card does not exist or the caller can't read it, as for `GET /items/{id}` | problem |

**Rules**

- Every item meets `Similar.eligible` for the caller at the time of the request.
- All empty answers are the same bytes. The reason is only in `SimilarDecision`.
- No model or outside call. Reads only: no activity, view or search query is recorded.
- Headers are those of the other item reads (private, not cached by shared caches).

## Screen contract

| Place | Shown when | Content |
|-------|------------|---------|
| Browse, pill above the action bar | settled card, suggestions loaded, no layer, hint, end page or notice | icon and "Similar" · "דומים"; accessible name "Similar cards" · "כרטיסים דומים" |
| Similar view, top | layer `similar` | back control, "Similar cards" · "כרטיסים דומים", position "1 / 3" |
| Similar view, rest | layer `similar` | the Browse stack and action bar for the suggestions; no pill, no end page |
| Card page, after the link to the deck | suggestions loaded | heading "Similar cards" · "כרטיסים דומים"; rows of title and type, linking to `/i/{id}` with the page's checked `back` |

Announcements: on opening "Similar cards, 1 of 3", on moving "2 of 3" with the card's title as in Browse, on return the Browse announcement for the starting card.
