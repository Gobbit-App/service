# Feature Specification: Card locations

**Feature Branch**: `073-card-locations`

**Created**: 2027-01-01

**Status**: Draft

**Input**: User description: "Need to add a location aspect to a deck: each card should have a location field which the backend should attempt to augment with spatial metadata; if a card has an address it should point to the exact lat/lng position. This will be the foundation for presenting a deck as a map, and a category as well if it makes sense, but first we must support the spatial metadata as much as possible. We should also try to add location data automatically as much as possible, with the ability for the user to correct it or add it when that doesn't succeed. The user should be encouraged to add one when we cannot, but it's not mandatory and for some cards it won't make sense; even if the user only adds a city name it should be useful."

## Background

Many cards are about a place: a restaurant, a clinic, a playground, a plumber who works in one town. Today the place is buried in the text, if it is there at all. Nobody can ask for "cards in Haifa" and be sure to get them, and a deck can't be shown as a map because no card knows where it is.

This feature gives every card one **location**: a short text people read ("Dizengoff 99, Tel Aviv", or only "Haifa") and, when Gobbit can work it out, a **position** behind it. Gobbit fills it in by itself where the source says it plainly. People correct it, add it, or say that it doesn't apply. It implements item B6 of the community go-list and is the base for a later map.

**What exists and stays**:

- An **event** already has a location text. That text is the event card's location; there is no second field.
- **Addresses found in shared content** are already listed on a card as details. They stay where they are, and become a source for the location.
- A member's **profile location** is about a person. It stays plain text and is never looked up.
- **Categories** stay as they are. A place is not a category.

**Out of scope**: any map, in the deck, a category or the editor; browsing or filtering by place or distance; more than one location on a card; filling in cards that exist already; new use of a model to find places; a list, count, badge or notification about cards without a location; opening hours, phone numbers or other facts about a place; structured data for search engines; looking up profile locations.

## Clarifications

### Session 2027-01-01, decided by the maintainer

- Q: Which service turns an address into a position? → A: Geoapify.
- Q: How many locations can a card have? → A: One.
- Q: What happens to an automatic match? → A: A clear match is applied and marked as found automatically. An unclear one is only suggested. Automation never overwrites a person's choice.
- Q: Which decks have locations? → A: All. A deck can also have an optional home area that improves the matching.
- Q: Where does automation look? → A: At structured sources (an event's location, map links, address data on a shared page) and at the addresses the existing smart-share extraction already finds. No new model calls. A hand-written card with an address only in its text gets a prompt.
- Q: How does a person correct a location? → A: They search and pick from the results, or keep plain text. There is no map.
- Q: Who sees a location? → A: Whoever can read the card, visitors of public decks included.
- Q: Are existing cards filled in? → A: No, only new cards.
- Q: Which deployment settings are approved? → A: Three: the service's key (optional; without it locations are plain text), a daily limit on lookups, and the service's address.

### Session 2027-01-01, assumed

- Q: What does the reader see, the text of the source or the service's version of it? → A: The text of the source or of the person. The position is found behind it. People recognise "the park behind the school"; a rewritten address would claim to be what somebody wrote. (assumed)
- Q: A shared page states one address but the match is unclear. Is the text shown? → A: Yes. The source says it, so it is as true as the rest of the card. Only the position is missing, and that is what is suggested. (assumed)
- Q: What counts as a clear match? → A: One place fits the whole text. When several fit about equally, one in or near the deck's home area wins; without a home area the match is unclear. If only a wider place fits (the city, for a text naming a street), the match is unclear. (assumed)
- Q: What if a source names several addresses? → A: None is applied, because Gobbit can't know which one the card is about. The person who edits is offered them. (assumed)
- Q: Can a card of any type have a location? → A: Yes. A survey about a park or a reminder at a clinic can have one, seen by the same people as the card. (assumed)
- Q: How does a person say that no place applies? → A: They remove the location, or choose "Not relevant" at a prompt. An event's prompt doesn't offer "Not relevant", because the text is part of the event: "Keep as text" ends the prompt, and clearing the text removes the location. Automation then leaves the card alone for good; a person can still add one later. (assumed)
- Q: And if the text is right but can't be found, like "Grandma's house"? → A: They choose "Keep as text". The prompt goes away and the text stays. (assumed)
- Q: Does a location change make a card read "Edited"? → A: No, as with a cover. A person's change is in the activity log; an automatic one is not, as with other automatic work. On an event the text is part of the event, so changing it reads as an edit, as today. (assumed)
- Q: How does a reader check a position without a map? → A: The location of a card with a position opens in a maps app. (assumed)
- Q: Do readers see that a location was found automatically? → A: No, only people who can edit the card do, in the editor and in review. (assumed)
- Q: Where is the prompt? → A: In the editor, in review and as one quiet line on the card's own page, for people who can edit it. Not in lists or Browse. (assumed)
- Q: Who sets the home area? → A: Owners, in the deck's settings, with the same search. Members with access to the settings see it; visitors don't. Changing it doesn't redo earlier matches. (assumed)
- Q: Does an import carry locations? → A: Yes, as a `location` field in sections files and a column in CSV files. Existing cards are not filled in, so this must ship before the community deck's notes are imported (go-list D3), or those cards would have no location. (assumed)
- Q: What happens when a proposal is applied to an existing card? → A: What a person chose on the card stays, "not relevant" included. Otherwise the card takes the proposal's location if there is one. An event's position always follows the event's text. (assumed)
- Q: What happens on a day when the limit is reached, or when the service is down? → A: Cards keep their text and wait. They are looked up when it is possible again, with no action from anyone and no prompt meanwhile. (assumed)
- Q: What leaves Gobbit? → A: Only the text being looked up (or a position, to get its address) and the home area's position. Never the card, the deck or the person. The privacy page says so. (assumed)
- Q: Does a location help search and Ask? → A: Yes. A card is found by its location text and by the city Gobbit worked out, and Ask can use them. (assumed)

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Say where a card is (Priority: P1)

An editor writes a card about a playground. Under Location they type "gan meir tel aviv", press "Find place" and pick the right result. Readers see the location on the card and one tap opens it in their maps app. For the plumber who works all over town the editor just types "Haifa".

**Why this priority**: it is the location itself. Everything automatic needs a way to be seen and corrected.

**Independent Test**: create one card with a picked place, one with only a city name and one with a text nobody can find. See each on the card, on its page and on the public page. Find the first by its city in search. Change one, remove one.

**Acceptance Scenarios**:

1. **Given** the editor of any card type, **When** a person searches for a place and picks a result, **Then** the card has that location with a position.
2. **Given** a person types a city name and saves without searching, **When** the lookup has run, **Then** the text is unchanged and the card has the city's position, known to be a city and not an exact spot.
3. **Given** a text no place fits, **When** it is saved, **Then** the text is kept and shown, without a position.
4. **Given** a card with a position, **When** a reader taps its location, **Then** a maps app opens at that position. Without a position the location is plain text.
5. **Given** a card in a public deck, **When** a visitor opens its public page, **Then** they see the same location, and nothing about how it was found.
6. **Given** a card with a location, **When** someone searches for the text or the city, **Then** the card can be found.
7. **Given** a person changes or removes a location, **When** the activity log is read, **Then** it says who changed the location and when, not what it was.
8. **Given** a member who can't edit the card, **When** they look at it, **Then** they see the location and no way to change it, and asking the server directly is refused.
9. **Given** an event, **When** its location is edited, **Then** there is one location field, and the event, the calendar entry and the card show the same text.

---

### User Story 2 - Locations that fill in by themselves (Priority: P1)

A member shares a restaurant's page. The proposal arrives with the address from the page as its location, marked "Found automatically". The publisher sees that it is right and publishes. When a member sends a location from a chat app, the pin becomes the card's location.

**Why this priority**: the request asks for as much as possible to happen automatically; few people fill in a field on every card.

**Independent Test**: share a page with one address in its data, a map link with a named place, a map link with only coordinates, an event page, and a page with three branch addresses. See the first four with the right position and the fifth with none and a prompt.

**Acceptance Scenarios**:

1. **Given** a shared page whose data states the address of its one place, **When** the proposal is made, **Then** the proposal has that address as its location, with a position if the match is clear, marked as found automatically.
2. **Given** a shared map link, **When** the proposal is made, **Then** the position is the place in the link, not the middle of the map view.
3. **Given** a map link with coordinates only, **When** the lookup has run, **Then** the location reads as an address; until then, or if none is found, it reads as the coordinates.
4. **Given** a share from which the existing extraction took exactly one address, **When** the proposal is made, **Then** that address is the location.
5. **Given** a source with several addresses, **When** the proposal is made, **Then** no location is set and the person who edits is offered the addresses.
6. **Given** a page that states only its publisher's or author's address, **When** it is shared, **Then** that address is not used.
7. **Given** a location a person set, changed or removed, **When** any automatic step runs later, **Then** it is unchanged, except that a text without a position can gain one.
8. **Given** a person pastes a map link or the address of a place's page into a new link card, **When** its preview arrives, **Then** the location field is filled in for them to keep, change or clear before saving.
9. **Given** a card that existed before this feature, **When** time passes, **Then** it gets no location unless a person adds one.

---

### User Story 3 - Import notes with their places (Priority: P2)

An owner imports the community's notes. Each card in the file may say where it is, and the cards arrive with their locations.

**Why this priority**: it is the largest single source of place cards, and existing cards are not filled in later.

**Independent Test**: import a sections file and a CSV with locations, publish, and see each location on its card, with positions for those that can be found.

**Acceptance Scenarios**:

1. **Given** a sections file whose card has `location: Haifa`, **When** it is imported, **Then** the preview shows it and the proposal has it.
2. **Given** a CSV with a `location` column, **When** it is imported, **Then** each row takes its own, and rows with an empty cell have none.
3. **Given** a location that is too long, **When** the preview is shown, **Then** that row is marked with the reason and not sent; a request that skips the preview is refused by the server.
4. **Given** an import of hundreds of cards with locations, **When** it has run, **Then** positions arrive over the following minutes without holding up the import.

---

### User Story 4 - A nudge when Gobbit can't tell (Priority: P2)

A publisher opens a proposal whose address fits two towns. One quiet line says the place is unclear and offers to choose it. They pick one, or keep the text, or say it's not relevant, and the line doesn't come back.

**Why this priority**: it is the encouragement the request asks for, and it only matters once locations exist.

**Independent Test**: create a card whose location fits several places. See the line as an editor and not as a reader. Answer it in each of the three ways, on three cards, and see it gone after each.

**Acceptance Scenarios**:

1. **Given** a location with an unclear match or no match, **When** a person who can edit the card opens it, reviews it or edits it, **Then** they see one quiet line offering to choose the place.
2. **Given** that line, **When** they choose a place, keep the text or (except on an event) say it's not relevant, **Then** it is gone for everyone and doesn't return for that text.
3. **Given** a card without a location whose title or text contains what looks like an address, **When** a person edits it, **Then** the location field offers that text as the location.
4. **Given** a card where nothing suggests a place, **When** a person edits it, **Then** the field is there and nothing asks for it.
5. **Given** a reader or a visitor, **When** they see any card, **Then** no prompt is shown.
6. **Given** any prompt, **When** the person ignores it, **Then** saving, publishing and everything else work as before.

---

### User Story 5 - A home area for the deck (Priority: P3)

The owner of a neighbourhood deck sets its home area to Haifa. From then on "Herzl 10" on a new card means the one in Haifa.

**Why this priority**: matching works without it; it turns unclear matches into clear ones for decks about one area.

**Independent Test**: with a street name that exists in several towns, add a card before and after setting the home area. See the first unclear and the second placed in the home town. Add a card with a full address abroad and see it placed abroad.

**Acceptance Scenarios**:

1. **Given** an owner in the deck's settings, **When** they search for a town and pick it, **Then** it is the deck's home area, and they can change or clear it.
2. **Given** a home area, **When** a text fits several places and one is in or near it, **Then** that one is used.
3. **Given** a home area, **When** a text clearly names a place far from it, **Then** the far place is used.
4. **Given** a member who isn't an owner, **When** they open the settings or ask the server directly, **Then** they can't change it.
5. **Given** a public deck, **When** a visitor reads it, **Then** the home area isn't shown.

### Edge Cases

- **No service configured**: the field works as plain text. "Find place" says that search isn't available and that the text can be kept. Nothing is lost, and waiting texts are looked up if a key is added later.
- **Daily limit reached or service down**: as in the clarification above. A person who searches is told that search isn't available right now and can save the text.
- **Text changed while its lookup is running**: the result for the old text is dropped and the new text is looked up.
- **Card deleted, archived or discarded meanwhile**: nothing is looked up for it. After a restore it is.
- **Coordinates typed by hand** ("32.0853, 34.7818"): used as the position at once; the text stays.
- **A location that isn't a place** ("Zoom", "online"): a clear match is unlikely; if a place is found anyway the person can keep the text without a position.
- **Hebrew, Greek and mixed text**: looked up as written and shown in its own direction inside a line of another direction.
- **A map link that opens through a consent page or a short address**: the place is taken from where the link leads.
- **A place at a country's or region's level** ("Greece"): accepted, and known to be that coarse.
- **Two editors change the location**: the last save wins, as with other fields.
- **A reminder that isn't revealed yet**: its location is as hidden as the reminder.
- **Personal decks**: work the same; the text is still sent for a lookup, which the privacy page says.
- **Offline**: locations are read as last loaded. Searching needs a connection and says so.
- **Drafts stored on a device before this feature**: open as before, with no location chosen.
- **A person's data export** contains the locations of their cards.

## Requirements _(mandatory)_

### Functional Requirements

**The location**

- **FR-001**: Every card, of every type, MUST be able to carry one location: a text of at most 200 characters and, optionally, a position. It is never required.
- **FR-002**: A position MUST carry how precise it is: an exact spot, a street, an area (neighbourhood, postcode or city) or a region (county, state or country). It MUST also carry the address, city and country it stands for where they are known.
- **FR-003**: An event's own location text MUST be its card's location. No event MUST show or store a position that belongs to a different text.
- **FR-004**: The location MUST be shown to everyone who can read the card: on the card in lists and Browse's full view, on the card's page and on its public page. With a position it MUST open in a maps app. Without a location nothing MUST be shown to readers.
- **FR-005**: A card MUST be findable by its location text and by the city of its position, in member search and, for public decks, in visitor search. Ask MUST be able to use both.
- **FR-006**: A person's data export MUST contain their cards' locations and their decks' home areas.

**Setting and correcting**

- **FR-007**: Whoever may edit a card MUST be able to set, change and remove its location, when creating it, when editing it and when reviewing a proposal. Everyone else MUST be refused by the server.
- **FR-008**: They MUST be able to search for a place and pick one of up to five results, or to save the text as typed.
- **FR-009**: A text saved without picking MUST be looked up in the background. A clear match MUST add a position and MUST NOT change the text.
- **FR-010**: A removed location, or one marked not relevant, MUST stay empty until a person adds one. A text kept as text MUST NOT be looked up again unless the text changes.
- **FR-011**: A person's change MUST be recorded in the deck's activity log, naming the location as changed and never its content. Automatic changes MUST NOT be recorded there, and neither an automatic change nor, except for an event's text, a person's MUST make a card read as edited.

**Finding it automatically**

- **FR-012**: When a card arrives by a share or email, Gobbit MUST look for its location in this order and use the first that applies: for an event, only the event's own location; a map link; the address data of the shared page; the single address the existing extraction found.
- **FR-013**: Address data of a page MUST be used only when it describes exactly one place, and never when it belongs to a publisher, organisation or author. When a source names several different addresses, none MUST be applied, and the editor MUST offer them.
- **FR-014**: A position stated by a map link or by the page's data MUST be used as it is. A map link's position MUST be that of the place, not of the visible map.
- **FR-015**: A match MUST be applied only when it is clear: one place fits the whole text, or exactly one of those that fit is in or near the deck's home area. Every other result MUST leave the card without a position.
- **FR-016**: A location found automatically MUST be marked so in the editor and in review, for people who can edit the card. The mark MUST go once a person sets the location.
- **FR-017**: Automation MUST NOT change or replace a location a person set or removed; it MUST only add a position to a text that has none and is waiting for one.
- **FR-018**: When a person makes a link card, the location found from its address or page MUST be offered in the location field, if that is untouched, before saving.
- **FR-019**: Cards that exist when the feature ships MUST NOT be looked up or changed until a person sets their location or the text of their event location. No new model call MUST be made for locations.

**Prompts**

- **FR-020**: People who can edit a card MUST see one quiet line, in the editor, in review and on the card's page, when its match is unclear, nothing was found, or several addresses were named. It MUST lead to choosing a place, keeping the text (when there is one) or, except on an event, "Not relevant".
- **FR-021**: The editor and review MUST offer a line of the title or text that looks like an address, in English, Hebrew or Greek, as the location when the card has none and nobody said it isn't relevant.
- **FR-022**: Prompts MUST NOT block anything, MUST NOT appear while a lookup is still waiting, and MUST NOT be seen by people who can't edit the card.

**Home area**

- **FR-023**: Owners MUST be able to set, change and clear one home area per deck, by searching and picking. It MUST be a preference and never a limit, MUST apply to later lookups only, and MUST NOT be shown to visitors.

**Import and merging**

- **FR-024**: An import MUST accept a location per card, in sections files and CSV files, in the app and in the command-line import. It counts as set by a person. One that is too long MUST be reported on its row before sending and refused by the server if sent anyway.
- **FR-025**: A proposal's location MUST be kept when it is published. When a proposal is applied to an existing card, a location a person set or removed there MUST stay; otherwise the proposal's MUST be taken if there is one. For an event, FR-003 holds.

**Limits, failures and privacy**

- **FR-026**: Lookups MUST stop at a configured number per day, and searches at a fixed number per member per hour. A member who reaches theirs MUST be told when to try again.
- **FR-027**: When a lookup can't be made (no service configured, daily limit reached, service failing), the card MUST keep its text and be looked up later without anyone acting. Saving, publishing, sharing and importing MUST never wait for a lookup or fail because of one.
- **FR-028**: Every lookup's outcome (clear, unclear, nothing found, put off and why), and every refused or unavailable search, MUST be recorded for the operator without the text, the address or the position.
- **FR-029**: Only the text or position being looked up, the home area's position and the language MUST be sent to the service, from Gobbit's servers and never from a person's device. The privacy page MUST name the service and what it receives whenever it is configured.
- **FR-030**: The credits the service and its map data require MUST be shown with the search results and on the privacy page.
- **FR-031**: Visitors MUST get only the text and the position. How a location was found, its state and the home area MUST NOT reach them.
- **FR-032**: After a location changes, by a person or automatically, the card's public page MUST show it on the next visit.

### Key Entities

- **Location**: belongs to one card. A text, who it comes from (a person or automation), what is known about its position (waiting, found, unclear, nothing found, kept as text, removed) and the position.
- **Position**: a point, how precise it is, and the address, city and country it stands for.
- **Home area**: belongs to one deck, or nothing. A name and a point.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A person adds a location to a card they are writing in under 20 seconds, search included.
- **SC-002**: On a prepared list of 30 real addresses and place names (ten each in Hebrew, Greek and English), at least 24 get the right position without help and at most one gets a wrong one.
- **SC-003**: Every one of a prepared set of shares with exactly one stated place (page data, named map link, coordinates link, event) arrives with that location, and none with several stated places gets one applied.
- **SC-004**: With the service working and the limit not reached, 95% of new locations have their outcome within two minutes; an import of 500 within 30 minutes.
- **SC-005**: No location a person set or removed is ever changed by automation.
- **SC-006**: With the service switched off, every way to create, edit, publish and import a card works as before.
- **SC-007**: No card that existed before the feature has a location unless a person gave it one or it is an event with a location text.
- **SC-008**: The location line and the location field fit a 360 px wide phone without sideways scrolling, in English and Hebrew.

## Assumptions

- Whoever may edit a card may be trusted with its location, so no new right is added.
- The position of a clear match is good enough for a pin. Gobbit doesn't promise navigation accuracy.
- The later map needs, for each card, a text, a point, its precision and its city. This feature stores exactly that and nothing for the map's display.
- The service allows its results to be stored for good, which the research confirms from its published terms.
- The home area is one town or region. A deck about two places leaves it empty.
- The feature ships before the community deck's notes are imported.

## Open Questions (BLOCKING)

None.
