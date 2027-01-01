STATUS: READY

# 073 Card locations — readiness

Spec, plan and tasks are complete, with no open blocking question. The three server settings were approved on 2027-01-01. The build itself starts with a test that needs a Geoapify key and some real map links (see "Needed before the build").

## Decisions to check

1. **Geoapify finds the places** (decided by the maintainer). Its terms allow keeping the results for good, which Google's don't. How well it handles Hebrew and Greek streets is not known yet. The first task measures it on 30 real places: at least 24 right and at most one wrong. If it fails, the build stops and the maintainer decides.
2. **A clear match is applied without asking** (decided by the maintainer). On a card that is published without review, the position is public without anyone having checked it. A wrong pin is possible, but only clear matches are used, editors see "Found automatically", and they can correct it.
3. **Existing cards are not filled in** (decided by the maintainer). This has to be live, with a key, before the community notes are imported. Otherwise those cards stay without a location unless someone adds it by hand.
4. **One location per card** (decided by the maintainer). A business with three branches gets one, or none. Allowing several later would mean changing how locations are stored and shown.
5. **People read the words of the source or of the person who wrote it**, not the service's version (assumed). "The park behind the school" stays as it is, with the position behind it. The one exception is a shared pin with only numbers, which becomes an address.
6. **When several addresses are named, none is chosen** (assumed). Editors are offered the list.
7. **"Not relevant", or removing a location, is final for automation** (assumed). It holds for everyone who edits the card. A person can still add a location later. An event's reminder doesn't offer "Not relevant", because the text is part of the event; "Keep as text" ends it.
8. **The reminder to add a place is quiet** (assumed). It is one line in the editor, in review and on the card's own page, only for people who can edit. It shows when a place was unclear or not found. A card that never mentioned a place gets no reminder, only the empty field.
9. **Only owners set a deck's home area** (assumed). It helps to choose between towns with the same street name, never limits where a card can be, and doesn't change earlier matches.
10. **The text of a location goes to an outside service**, from personal decks too. Only that text or position, the home area's position and the language are sent; never the rest of the card, the deck or the person. The privacy page says so.
11. **Finding a city can refresh a card's search data** (assumed). No AI is used to find places. But when a lookup adds a city that the text didn't name, the card's data for search by meaning is made again, as after any edit. This is a small extra cost per such card.

## Deviations

- **From the request**: an address does not always get an exact position. When it is unclear, the card keeps the text and an editor is asked, because a wrong pin is worse than none.
- **From the request**: a card written by hand with an address only in its text is not filled in by itself. The editor offers that line as the location, one tap away.
- **From the request**: there is no map yet, for a deck or a category. This stores what a map will need.
- **From the rule that limits can be tuned per server**: how many place searches a member can make in an hour is fixed in the code. Another setting would need its own approval, and the daily limit already protects the service's quota.

No review findings were skipped.

## Needed before the build

- **A Geoapify key** on the machine that builds this. Without it the first task stops and asks.
- **Real map links** shared from an Android phone and an iPhone (Google Maps, Apple Maps, Waze, OpenStreetMap), of public places only. The second task stops and asks for those it can't make itself.

A machine that implements ready specs by itself will halt at these two points if they are missing.

## Blocking open questions

None.

## Other clarification assumptions

- A match is clear when one place fits the whole text, or when only one of several is in or near the home area.
- Cards of every type can have a location, surveys and reminders included. An event keeps its one location.
- "Keep as text" ends the reminder for a text that can't be found, such as "Grandma's house".
- A changed location doesn't make a card read "Edited", except on an event. A person's change is in the activity log, without the content.
- A location with a position opens in a maps app.
- Readers don't see that a location was found automatically.
- Imported files can carry a location per card.
- When a proposal is applied to an existing card, what a person chose on that card stays.
- When the daily limit is reached or the service is down, cards wait and are looked up later by themselves.
- Search and Ask can use the location and its city.

## Not confirmed yet

- The matching thresholds are starting values; the first task sets them.
- The review checklist has 29 open questions for the reviewer. They are not ticked by this run.
- No security audit was made, by the maintainer's choice.

## Constrained-Field Coverage (final analyze)

| Field | Tasks | Result |
|-------|-------|--------|
| `Location.text` | T005, T023 | covered |
| `Location.by`, `state`, `place`, `candidates` | T005 | covered |
| `Position.lat`, `lng` | T005 | covered |
| `Position.precision`, `label`, `city`, `countryCode` | T001, T005 | covered |
| `HomeArea.label`, `lat`, `lng` | T005, T045 | covered |
| `ImportRow.location` | T039 | covered |
| `Limits.daily` | T007 | covered |
| `Limits.memberSearches`, `searchResults` | T005, T017 | covered |
| `Limits.batch`, `pause` | T019 | covered |
| `Limits.timeout` | T001 | covered |
| `Limits.counterAge` | T010 | covered |
| `Match.minConfidence`, `lead`, `samePlaceMetres`, `homeKm`, `types` | T001 | covered |

## Review stages

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 3 | 7 | 7 | 0 |
| ponytail-review | 2 | 4 | 4 | 0 |
| security-audit | not run | – | – | – |
| readiness | 1 | 2 | 2 | 0 |
