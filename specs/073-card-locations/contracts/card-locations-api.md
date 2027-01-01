# Contract: Card locations

Fields, limits and states: [data-model.md](../data-model.md). Errors are `application/problem+json` as everywhere. The client is regenerated with `pnpm api:openapi`.

## Changed routes

| Route | Change |
|-------|--------|
| `POST /decks/{id}/items`, `PATCH /items/{id}` | Optional `location` (Location input). Same rights as today. 422 for a shape or range error, or for an event whose `location` contradicts its payload; the problem names the field `location` |
| Every answer with a member's card | `location` (Answers in the data model) |
| `POST /decks/{id}/link-preview` | Beside `preview`, optional `location`: `{ text, place }`, with `place` `null` when only a text was found. Absent when nothing was found, also when `preview` is `null` |
| `POST /decks/{id}/imports` | Each row may have `location` (Import row) |
| `PATCH /decks/{id}` | Optional `homeArea`: Home area to set, `null` to clear. Owners only: others get the 403 that the deck's `language` gives. Personal decks may set it |
| Every answer with a member's deck | `homeArea` |
| `GET /public/{slug}/items…`, `/public/{slug}/search` | Card `location`: `null` or `{ text, lat, lng }` |
| `GET /me/export` | Card `location`, deck `homeArea` |

## New route

`POST /decks/{id}/places/search`, right `item.create`, route class `deck`.

```json
{ "q": "gan meir tel aviv" }
```

200:

```json
{
  "status": "ok",
  "places": [
    {
      "lat": 32.0731,
      "lng": 34.7719,
      "precision": "exact",
      "label": "Meir Garden, King George Street, Tel Aviv-Yafo, Israel",
      "city": "Tel Aviv-Yafo",
      "countryCode": "il"
    }
  ]
}
```

| Case | Answer |
|------|--------|
| Results | `status: "ok"`, the service's order, at most `Limits.searchResults` |
| Nothing found | `status: "ok"`, `places: []` |
| `q` is coordinates | `status: "ok"`, one place, without calling the service |
| No key, daily limit reached, service failing | 200, `status: "unavailable"`, `places: []`; the reason goes to the decision event only |
| Member's hourly limit | 429 with `Retry-After` |
| No right, or a deck the caller can't see | 403, 404, as for creating a card |
| `q` breaks `Location.text` | 422 |

The answer isn't cached. `q` appears in no log.

## The service

Requests, all `GET` on `GEOCODING_API_URL`, through the guarded fetch (D740):

| Use | Path | Parameters besides the key |
|-----|------|----------------------------|
| Look up a text; a person's search | `/v1/geocode/search` | `text`, `lang`, `limit`, `format=json`, `bias` (the home area's point, or the value that turns the default preference off) |
| Address of a position | `/v1/geocode/reverse` | `lat`, `lon`, `lang`, `limit=1`, `format=json` |

`lang` is the deck's language. Nothing else is sent: no card, deck, member, referrer or contact address.

| The service answers | Client result |
|---------------------|---------------|
| 200 with results or none | the results |
| 400 | nothing found (the text is invalid for it) |
| Anything else, a timeout, a malformed body | failure; no retry in the same run |

The fake in `e2e/fake-geocoder/` implements both paths for a fixed set of texts: one clear, one with several towns, one unknown, one that fails.

## Import files

Sections file, among a card's fields:

```text
## Meir Garden
location: Gan Meir, Tel Aviv
```

CSV: a column named `location`. Rows that break `ImportRow.location` are marked in the preview and by the command line with the source line, and refused with 422 if sent.

## Decision events

| Event | Outcome · reason | Fields | Level |
|-------|------------------|--------|-------|
| `location.lookup` | `found`, `unclear`, `not_found` | item, deck, job id | info |
| `location.lookup` | `deferred` · `no_key` (once, at worker start), `over_budget`, `provider_error` (once per run) | job id | warn; `no_key` info |
| `place.search` | `unavailable` · `no_key`, `over_budget`, `provider_error` | deck, actor, request id | warn; `no_key` info |

A refused search (429) is recorded by the existing rate-limit event.
