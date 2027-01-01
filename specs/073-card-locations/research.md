# Research: Card locations

Decisions D735–D760, continuing after `072-second-factor` (D734). D735, D739, D741 and D742 become **ADR-105** ("One location per card, placed by a sweep through Geoapify"). Every number, limit and field constraint is in [data-model.md](data-model.md) only.

Services were compared from their published pages on 2027-01-01. Prices and quotas change; check them again before a production key is made.

## The location

### D735: One nullable column on the card

- **Decision**: `items.location`, one `jsonb` column that holds the text, who it comes from, what is known about its position, and the position. `NULL` means that nobody, person or automation, has decided anything. The shape is guarded by a CHECK. A partial index covers only the cards that wait for a lookup.
- **Rationale**: the sibling is `items.cover`: one optional object that belongs to one card, read and written with it. The spec wants one location per card (FR-001). Every read of a card already loads the row, so nothing joins.
- **Alternatives**: a side table like `reminders` (a join on every read, and the state needs no schedule or history); separate columns (eight of them, set and cleared together); PostGIS or a spatial index (nothing asks a spatial question yet; a deck has hundreds of cards, and a later map can read points from the column).

### D736: An event's location text stays in the event

- **Decision**: `payload.location` stays the only text of an event. The column keeps the position and a copy of the text that the position belongs to. One helper, called wherever an event's payload is written, resets the column to "waiting" when the event's text changed, and to "removed" when it was cleared. Answers built from a card never give a position whose text differs from the event's.
- **Rationale**: FR-003 and FR-019. Calendar files, extraction, the event notices and imports all read `payload.location`. Comparing the old and the new payload, not the payload and the column, keeps old events untouched when something else on them is edited. Their answer still gives the event's text, as kept text, so the editor's field opens with it and a save can't clear it unseen.
- **Alternatives**: move the text to the column (a data migration and every reader of events changes); a database trigger that resets the column (hides a rule that needs to know who wrote).

### D737: A small input with four meanings

- **Decision**: create and edit take an optional `location`. Absent means unchanged. `null` means removed or not relevant. A text alone means "look it up". A text with a picked place means "this one". A text with `place: null` means "keep as text". The server sets who and which state. For an event the text must equal the event's own.
- **Rationale**: the same convention as `cover` (absent keeps, `null` clears). The editor owns the card, so a position sent by the browser is checked for shape and range and otherwise trusted: someone who can edit the text could write a wrong address too.
- **Alternatives**: sign each search result or fetch it again by id on save (a lookup in the save path, against FR-027, to stop people from misplacing their own card); a separate route for the location (two saves for one form).

### D738: A location doesn't make a card "Edited"

- **Decision**: the new column is left out of the column list of the trigger that sets `updated_at`, like the cover and the last checked date.
- **Rationale**: FR-011. An event's text is in the payload, which is in the list, so an edited event still reads as edited.
- **Alternatives**: none that keep FR-011.

## The service

### D739: Geoapify

- **Decision**: Geoapify for turning text into places, positions into addresses, and for the person's search. Decided by the maintainer.
- **Rationale**: its published terms let results be stored (<https://www.geoapify.com/geocoding-api/>: "we do not restrict you from storing results"; <https://www.geoapify.com/address-autocomplete/>: "you can store and cache your address results and suggestions"). It takes a language, a preferred point, and answers a confidence, a match type and a result type, which the clear-match rule needs. The data is OpenStreetMap's, so credit is due to both.
- **Alternatives**: Google (positions may be kept 30 days only); Mapbox and HERE (permanent storage is a separate product); LocationIQ (free results may be kept for 48 hours); OpenCage (the free tier isn't for production); the public Nominatim (one request a second and no use as a search box); our own Nominatim (a large service to run).
- **Not confirmed**: how good it is for Hebrew and Greek streets. The first task measures it against SC-002 before anything is built on it. If it fails, the maintainer decides; nothing else in the design depends on the vendor except the client.

### D740: One client, through the guarded fetch

- **Decision**: `createGeoapifyClient` in `apps/api/src/places/`, the shape of `domains/cloudflare.ts` (`null` when not configured, a result object and never a throw), on top of `createSafeJsonFetch`. When `GEOCODING_API_URL` isn't the default, the operator chose the host, so the guard's private-address and port checks are off for that client. The key goes only as the query parameter that the service requires, so no log line, error or event carries the request's URL.
- **Rationale**: constitution IV names `safe-fetch` as the only way out, and the usage poll already calls vendors through it. The e2e fake lives on a private address and needs no further setting.
- **Alternatives**: plain `fetch`, as the Cloudflare and Google clients do (an exception to the constitution for no gain); the vendor's package (a dependency for three GET requests).

### D741: What a clear match is

- **Decision**: a pure function, `pickMatch(results, home)`. It drops results that match only a wider place than the text names or that are below the minimum confidence; it treats results close to each other as one place; it drops a region when an area of the same name also fits (Haifa the city, Haifa the district). One place left, or one clearly ahead: clear. Several left and exactly one near the home area: clear. Several: unclear. None left: unclear when the service answered something, not found when it answered nothing. The home area is also sent as a preference. Without one, the service's own default preference for the server's country is turned off.
- **Rationale**: FR-015. A wrong pin is worse than a prompt (SC-002 allows one wrong in thirty and six without an answer). All thresholds are constants in one file, set by the first task from real answers.
- **Alternatives**: trust the first result (the service always answers something); a model as judge (new model calls are out).

### D742: One sweep every minute, no queue at the write paths

- **Decision**: a scheduled job, `place-sweep`, the shape of `reminder-sweep`. Each run takes a batch of waiting cards that are published or proposed, in random order, one after the other with a pause, and stops at the first failure of the service. A waiting card without a position is looked up by text; one with a position gets its address. The result is written only if the card still waits and has the same text. Then the public page is purged and the card's embedding is queued, as after any write.
- **Rationale**: the state is on the card, so nothing is lost when the worker is down, the limit is reached or no key is set (FR-027), and there is one path instead of an enqueue in create, edit, propose, import, merge and restore. The batch and the pause meet SC-004 and the service's rate. Random order keeps one bad card from blocking the others.
- **Alternatives**: a job per card plus a sweep for misses, as for embeddings (faster by a minute, twice the code); a lookup inside the save (FR-027 forbids it); a count of attempts (random order makes it unnecessary; a text the service rejects as invalid becomes "not found").

### D743: The limits

- **Decision**: the daily limit is one counter in `rate_limit_counters` with a one-day window, shared by the sweep and people's searches. A member's searches have an hourly limit through the existing `rateLimit.enforce`. The purge of old counters must keep a day's window, so its age limit grows.
- **Rationale**: FR-026. Today the purge drops counters older than two hours, which would reset a daily count at random. This was found by reading, not by a failure, so it gets a test.
- **Alternatives**: a counter in memory (two processes, and it resets on each deploy); a separate share for people (one more number to tune; an exhausted day leaves plain text, which works).

### D744: A search by a person is its own route

- **Decision**: `POST /decks/{id}/places/search` with the text in the body, for whoever may create cards in the deck. It answers up to the maximum number of results, or that search isn't available. The person presses a button; there is no search while typing.
- **Rationale**: a POST keeps the text out of request logs. "Not available" is an answer, not an error, because the form continues with plain text. The route has a deck because the right, the language and the home area come from it.
- **Alternatives**: suggestions while typing (many times the lookups, a combobox the app doesn't have, and the spec asks for a search); calling the service from the browser (FR-029 forbids it and it would show the key).

## Finding it automatically

### D745: Map links are read, not looked up

- **Decision**: a pure parser in `@gobbit/shared/location` reads Google Maps, Apple Maps, Waze and OpenStreetMap addresses. From Google it takes the place's own marker or a query of coordinates, and the place's name; the `@lat,lng` part is the visible map and is never used. A link that opens through a short address is parsed from the address it led to, also when the page behind it can't be read, and a consent page is unwrapped to the address it continues to. A link with a name and no position gives the name as text to look up.
- **Rationale**: FR-014. These formats are not promised by anyone, so the parser answers "nothing" for what it doesn't know, and a task collects real links from phones first.
- **Alternatives**: Google's API to resolve links (a second vendor whose positions may not be stored).

### D746: Page address data

- **Decision**: `extractPage` also reads JSON-LD things that have an `address` or `geo`. Things that are a publisher, an organisation in general or a person are skipped, and so is anything nested as a publisher, author or seller. The same place named twice counts once. Exactly one: its address is the text and its `geo`, if it has one, is the position. Several: none is applied, and their addresses are kept as candidates.
- **Rationale**: FR-013. The most common address in page data is the publisher's own office.
- **Alternatives**: microdata and Open Graph place tags (rare; add when a real page needs it); reading addresses from page text (that is what the existing extraction does).

### D747: The order of sources, in one function

- **Decision**: `chooseLocation(source, entities, card)` runs once, when the proposal is built. An event uses its own text only. Otherwise: map link, page data, the single address of the extraction. Several addresses, from the page or from the extraction, give "unclear" without a text and with the addresses as candidates. Sharers without smart share go through the same function; they just have no extracted addresses.
- **Rationale**: FR-012. The candidates are stored with the location, because page addresses exist nowhere else after the job, and are dropped when the location is decided. The page's position isn't used for an event, because its text can come from several sources and FR-003 ties the position to the text.
- **Alternatives**: put page addresses among the card's extracted details (readers would see details nobody asked for).

### D748: Coordinates

- **Decision**: a text that is only a pair of coordinates is a position at once. The sweep then asks for its address, to know the city. If automation set the text, the address replaces it; a person's text stays, and so does an event's (D736).
- **Rationale**: a pin sent from a chat app is exactly this, and "32.0853, 34.7818" means nothing to a reader.
- **Alternatives**: keep the numbers (User Story 2 scenario 3 says otherwise).

### D749: Link cards made by hand

- **Decision**: the answer of `POST /decks/{id}/link-preview` gets an optional `location` beside `preview`, from the same map-link and page-data functions. The editor fills its location field if the person hasn't touched it. What they save counts as theirs.
- **Rationale**: FR-018. Beside and not inside `preview`, because the preview is stored on the card as it is.
- **Alternatives**: find it after saving in the snapshot job (it would appear on a card the person already left).

### D750: Existing cards

- **Decision**: no backfill. A card with `NULL` is never picked by the sweep. The column's one-time rebuild of the search text gives the same text for every existing card.
- **Rationale**: FR-019 and SC-007.
- **Alternatives**: none; decided by the maintainer.

## Prompts

### D751: One line, from the stored state

- **Decision**: the prompt depends only on the state: unclear or not found. It is shown in the location field (editor and review) and as one line on the card's page that opens the editor. The three answers are the field's own actions. An event has two, without "Not relevant": its text belongs to the event, and "Keep as text" already ends the prompt.
- **Rationale**: FR-020 and FR-022. The answers change the state, so the line goes for everyone with no record of who dismissed what.
- **Alternatives**: a dismissal per person (someone would be asked again about a settled question).

### D752: A line that looks like an address

- **Decision**: a pure function in `@gobbit/shared/location` finds the first line with a street word in English, Hebrew or Greek beside a number, and the location field offers it with one tap. It runs only in the editor and in review, on what is on the screen. Nothing is sent or stored.
- **Rationale**: FR-021 without a model call. A wrong offer costs one ignored line.
- **Alternatives**: look every such line up (sends card text to the service, against FR-029).

## Around it

### D753: Search

- **Decision**: a new six-argument `item_search_text` calls today's five-argument function and appends the location's text, unless the card is an event (its text is there already), and the city, unless the text contains it. The generated column is dropped, added again with the new function and its index created again, as migrations 0009 and 0013 did. The same two values go to Ask beside the payload's text.
- **Rationale**: FR-005 with no new query: member search, visitor search and Ask all read this column. Calling the old function leaves existing cards' text, and so their embeddings, byte for byte the same.
- **Alternatives**: a separate condition in the search (two arms and two places to rank); copying the function's body (0036 already replaced it once, and a copy would drift).

### D754: A found city re-embeds the card

- **Decision**: accepted. A lookup that adds a city to the search text makes the embedding stale, and it is refreshed by the normal path. A lookup whose city is already in the text doesn't.
- **Rationale**: FR-019's "no new model call" is about finding places. The refresh is what every change of a card's text does already, and without it search by meaning wouldn't know the city.
- **Alternatives**: keep the city out of the embedding (two different texts for one card); delay the first embedding until the lookup is done (new cards would be missing from search by meaning when no key is set).

### D755: The deck's home area

- **Decision**: a nullable `jsonb` column `decks.home_area` with a name and a point, changed by owners through the existing deck edit, picked with the same search. Members get it with the deck; visitors don't. Personal decks can have one.
- **Rationale**: FR-023. The deck's edit compares old and new values to log what changed, so this first object value needs a comparison by content.
- **Alternatives**: guess it from the deck's cards (surprising, and wrong for the first cards, when it matters).

### D756: What readers and visitors get

- **Decision**: members get the whole location with the card, and only people who can edit see the mark and the prompt. Visitors get the text and the point. A position opens `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`, built by one shared function for the app and the public page; phones open their maps app from it.
- **Rationale**: FR-004 and FR-031. The state isn't a secret for members, only noise, so the web hides it as it hides other edit-only parts. Google's address is documented, needs no key and sends nothing until it is tapped.
- **Alternatives**: `geo:` links (not handled on iPhone and desktop); a choice of maps app (an option nobody asked for).

### D757: Import and merge

- **Decision**: `location` is a field in sections files and a column in CSV, beside `as-of`, through the same parser in web and command line. The proposal stores it as a person's text that waits for a lookup. The merge patch keeps the target's location when a person set or removed it, and otherwise takes the proposal's if it has one; events follow D736.
- **Rationale**: FR-024 and FR-025; `as-of` went the same way (069). Only text, link and media cards can be imported, so events don't come up.
- **Alternatives**: none smaller.

### D758: Activity log and decision events

- **Decision**: a person's change is the existing `updated` entry with the field name `location`, which events already use. Automatic writes log nothing there. The sweep writes `location.lookup` for each card with its outcome; when it has to stop, it writes one "put off" event for the run, with the reason, not one per waiting card. A worker that starts without a key writes it once. A search that isn't available writes `place.search`. None has a text, an address or a position.
- **Rationale**: FR-011 and FR-028, constitution VIII. Decisions are counted by the logger, so no metric is added.
- **Alternatives**: a source in the usage poll (the service has no usage call; our own counter is the limit).

### D759: Privacy and credits

- **Decision**: the privacy page gains one entry, shown only when a key is set, that names the service, what it receives and that a card's text around the location is never sent. "Powered by Geoapify" and "© OpenStreetMap contributors", as links, stand under the search results and on the privacy page.
- **Rationale**: FR-029 and FR-030. Both credits are required by the terms.
- **Alternatives**: a credit on every card (not asked for by the terms for stored text; it would sit on every reader's screen).

### D760: Tests with a fake service

- **Decision**: a fake geocoder in the e2e stack, like `e2e/fake-cloudflare`, reached through `GEOCODING_API_URL`. One step in an existing smoke journey picks a place; everything else is in the full tier. Integration tests inject the client. A small script, run by hand with a real key, measures SC-002 and prints the pass count; its list has only public places.
- **Rationale**: constitution V puts a change to card editing that adds a setting and a third-party call in smoke, and allows a third party to be replaced at the network edge.
- **Alternatives**: calling the real service in tests (cost, and tests that fail with it).
