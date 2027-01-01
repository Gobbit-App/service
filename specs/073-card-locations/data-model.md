# Data model: Card locations

This file is the only place where field constraints, limits and thresholds are written; tasks and contracts cite `Entity.field`. Reasons are in [research.md](research.md).

One migration, the next free number (`0048` on today's `main`), with a hand-written down file. No new table.

## Location

`items.location`, `jsonb`, nullable (D735). `NULL`: nobody decided anything; every card that existed before the migration has it.

| Field | Type | Constraint |
|-------|------|------------|
| `text` | string, optional | Trimmed, one line, 1–200 Unicode code points: the existing `EVENT_LOCATION_MAX`, reused as `LOCATION_TEXT_MAX`. For an event: a copy of `payload.location`, the text the position belongs to (D736) |
| `by` | `auto` \| `person` | Required |
| `state` | `waiting` \| `found` \| `unclear` \| `not_found` \| `text` \| `removed` | Required; see States |
| `place` | Position, optional | Required in `found`; allowed in `waiting`; absent in every other state |
| `candidates` | string[], optional | 2–5 different texts, each within `Location.text`; only in `unclear` without a `text` |

CHECK `items_location_chk` (hand-written, null-safe like `items_cover_chk`): an object; `by` and `state` from the lists; `text` a string of at most 200 characters; `found` has `place`; `removed` has neither `text` nor `place`; `place.lat` and `place.lng` are numbers in range.

Partial index `items_location_waiting_idx` on `items (id)` where `location ->> 'state' = 'waiting'`.

The column is **not** in the column list of `items_set_updated_at` (D738).

### States

| State | Means | Prompt (FR-020) | Leaves it |
|-------|-------|-----------------|-----------|
| `waiting` without `place` | The text is to be looked up | no | The sweep: `found`, `unclear`, `not_found` |
| `waiting` with `place` | The position is known, its address isn't yet. Readers already get the position | no | The sweep: `found`, always; without an answer from the service the `place` stays as it was |
| `found` | Text and position | no | A person |
| `unclear` | Several places fit, only a wider one does, or several addresses were named (`candidates`) | yes | A person |
| `not_found` | The service knows nothing for the text | yes | A person |
| `text` | A person chose "Keep as text" | no | A person |
| `removed` | A person removed it or chose "Not relevant" | no | A person |

A person can move a location from any state to `waiting` (a text alone), `found` (a picked place), `text` or `removed`. Automation creates a location on a new proposal, and afterwards only moves `waiting` on. A database row in any other state is never written by automation (FR-017).

A text that is a pair of coordinates (D748) starts as `waiting` with a `place`, whoever set it.

## Position

`Location.place`; also the shape of a search result.

| Field | Type | Constraint |
|-------|------|------------|
| `lat` | number | −90 to 90, rounded to 6 decimals |
| `lng` | number | −180 to 180, rounded to 6 decimals |
| `precision` | `exact` \| `street` \| `area` \| `region` | Required; from the service's result type, below. `exact` for coordinates, map links and page data |
| `label` | string, optional | At most 300 code points; the address as the service writes it |
| `city` | string, optional | At most 100 code points |
| `countryCode` | string, optional | Two lower-case letters |

| Service's result type | `precision` |
|-----------------------|-------------|
| `amenity`, `building` | `exact` |
| `street` | `street` |
| `suburb`, `district`, `postcode`, `city` | `area` |
| `county`, `state`, `country`, `unknown` | `region` |

Values that come from the service are cut to these lengths, not refused. Values that come from a browser are refused with 422.

## Location input

`location` in the create and edit bodies (D737). Strict object.

| Value | Stored |
|-------|--------|
| absent | Create: `NULL`. Edit: unchanged |
| `null` | `{ by: person, state: removed }` |
| `{ text }` | `{ text, by: person, state: waiting }`; for coordinates also `place`. When the text is the stored one and the state is `found` or `text`: unchanged |
| `{ text, place }` | `{ text, by: person, state: found, place }` |
| `{ text, place: null }` | `{ text, by: person, state: text }` |

For an event: `text` must equal the event's resulting `payload.location`, and `null` needs an event without one; otherwise 422. Without `location` in the body, a changed `payload.location` acts as `{ text }`, and a cleared one as `null`. On an old event (a `NULL` column), `{ text }` with the text it already has changes nothing: the column stays `NULL` (FR-019).

A body can't set `by`, `state` or `candidates`.

## Home area

`decks.home_area`, `jsonb`, nullable (D755). `NULL`: none. Its fields are cited as `HomeArea.label`, `HomeArea.lat` and `HomeArea.lng`.

| Field | Type | Constraint |
|-------|------|------------|
| `label` | string | 1–200 code points |
| `lat`, `lng` | number | As `Position.lat`, `Position.lng` |

CHECK `decks_home_area_chk`: null, or an object with a string `label` and numbers in range. Owners only; allowed for personal decks.

## Search text

`items.search_text` is generated by `item_search_text(type, title, body, payload, entities, location)` (D753), IMMUTABLE and PARALLEL SAFE like the function it calls:

- the five-argument result, unchanged;
- plus `location.text`, when the card isn't an event;
- plus `location.place.city`, when the text doesn't contain it (compared after `search_normalize`).

With `location` `NULL` or `removed` the result is byte for byte the five-argument one. The five-argument function stays. The down file restores the column on it.

## Limits

| Name | Value | Where |
|------|-------|-------|
| `Limits.daily` | `GEOCODING_DAILY_LIMIT`, default 2500, a positive integer; one day in UTC; sweep and searches together | env |
| `Limits.memberSearches` | 60 per member per hour | constant in `usage-limits.ts` |
| `Limits.searchResults` | 5 | constant |
| `Limits.batch` | 50 cards per run, one run a minute | constant |
| `Limits.pause` | 250 ms between calls, one call at a time | constant |
| `Limits.timeout` | 10 s per call | constant |
| `Limits.counterAge` | 48 h; the purge of old rate counters | constant |

Counter keys: `geocoding:day` (daily) and `place-search:user:<id>` (hourly; carries the user id, so `personal-data.ts`'s existing rule for the table covers it).

## Matching

Starting values in one file, `apps/api/src/places/match.ts`. The probe (T001) confirms or changes them, and this table with them.

| Name | Start value | Meaning |
|------|-------------|---------|
| `Match.minConfidence` | 0.8 | Results below it don't fit |
| `Match.lead` | 0.15 | A result this far ahead of the next place is the only one |
| `Match.samePlaceMetres` | 500 | Results closer than this are one place |
| `Match.homeKm` | 50 | "In or near" the home area |
| `Match.types` | `full_match`, `inner_part`, `match_by_building`, `match_by_street` | The service's match types that fit the whole text |

## Who writes a location

| Who | When | What |
|-----|------|------|
| A person | Create, edit, review edit | Location input |
| `proposeItem` | A share or email becomes a proposal | `chooseLocation` (D747): `by: auto`. How many addresses a source names is counted first; then a text that breaks `Location.text` is left out, never cut, and the next source is tried. Of several addresses, the first ones that fit `Location.candidates`; fewer than two left: `NULL` |
| Import | A row has a location | `{ text, by: person, state: waiting }`, plus `place` for coordinates |
| Applying a proposal to a card | Publish as an update | The target's when `by` is `person`; else the proposal's when it isn't `NULL`; else the target's. An event: the column that belongs to the resulting text |
| `place-sweep` | Every minute | Only from `waiting`, only when text and state are still what it read, only `published` and `proposed` cards that aren't deleted, in decks that aren't deleted. The text stays, with one exception (D748): coordinates that automation set become the address found for them, cut to `Location.text`. Not on an event, whose text is its own (D736) |

Archive, restore, delete, undelete, publishing as new, the link snapshot and an event's roll to its next date don't touch the column.

## Import row

| Field | Type | Constraint |
|-------|------|------------|
| `ImportRow.location` | string \| null | As `Location.text`. A present but empty field in a sections file is an error, as for `as-of`; an empty CSV cell is `null` |

## Answers

| Answer | Gains |
|--------|-------|
| Card (members) | `location`: `null` or `{ text, by, state, place, candidates }`, with `null` for what is absent. For an event, `text` is always the payload's, and `place` only when it belongs to it. An old event with a text and a `NULL` column answers `{ text, by: person, state: text }` with that text, and the column stays `NULL`; without a text it answers `null` |
| Public card | `location`: `null` or `{ text, lat, lng }`, with `lat` and `lng` `null` without a position; `null` when there is no text. Nothing else |
| Deck (members) | `homeArea`: `null` or Home area |
| Public deck | Nothing |
| Personal data export | The card's `location` and the deck's `homeArea`, as stored |

## Activity

A person's change of text, place, or removal adds `location` to the names in the `updated` entry; for an event, a change of text does, as today, and so does a picked place. `waiting → found` and every other automatic write adds nothing.
