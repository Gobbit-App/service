# Feature Specification: Last checked date

**Feature Branch**: `069-last-checked`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "Cards get a "last checked" date, separate from verified_at (which stays the publish date). New nullable column; existing cards stay empty and show nothing. Import accepts an "as of" month that sets it. Anyone with item.publish can press "Still correct" to set it to today; ordinary edits do not change it. Members and public pages show it. Publishers get a "cards to check" list, oldest first, for cards not checked in 6 months (code constant), falling back to publish date when empty; reuse the "Links to check" pattern. No env vars, model calls, notifications or source-change detection."

## Background

A phone number, a price or an opening hour goes stale without anyone noticing. Cards today say when they were added, edited and published, but none of these says when somebody last confirmed the content. A card published yesterday from a two-year-old note looks fresh.

This feature adds one date with one meaning: **the last time someone confirmed this card is right**. An import can state it, a publisher can renew it with one press, and readers see it. Publishers get a list of the cards that have gone longest without it.

**What exists and stays**:

- The **publish date** keeps its meaning and its rules. It is not shown as a check date.
- **Links to check** lists links that seem dead or changed. It answers "does the address work?", not "is the card right?". It stays as it is, and a working link does not count as a check of the card.

**Out of scope**: choosing or typing a check date by hand in the app; clearing the date; setting the date when creating, editing or sharing a card; pressing "Still correct" for many cards at once; a count, badge, reminder or notification about cards to check; showing who checked a card to readers; changing the six months per deck or per card; noticing that a source page changed; any use of a model; using the date in search, Ask or ordering outside the new list.

## Clarifications

### Session 2026-12-26

- Q: How precisely is the date shown? → A: As month and year everywhere ("Last checked March 2026"). An import only knows the month, so showing a day would claim more than anyone said, and two formats would need explaining. The month is read in UTC, so everyone sees the same one. (assumed)
- Q: What does an "as of" month look like in an import? → A: `as-of: 2026-03` as a card field in a sections file, and an `as-of` column in a CSV. "As of" with a space is read the same way, because it is the natural way to write it and would otherwise silently end up in the card's text. Plain lines and Markdown lists have no fields, so they have no "as of". (assumed)
- Q: Which months are accepted? → A: January 2000 up to the current month. Anything else is an error on that row, like any other bad field. (assumed)
- Q: Where can the date come from? → A: Only from an import and from "Still correct". Creating, editing and sharing a card can't set it, so the date can't be claimed on the side. (assumed)
- Q: Who can set it through an import? → A: Importing already needs the right to publish, the same right "Still correct" needs. (assumed)
- Q: What happens when an imported proposal is applied as an update to an existing card? → A: The proposal's date replaces the card's when it has one, even an older one, because the text now comes from that proposal. Without one the card keeps its date, and an event, reminder or survey never takes one. (assumed)
- Q: Does publishing a card count as checking it? → A: No. The date stays empty and the list falls back to the publish date, as described. (assumed)
- Q: Does "Still correct" make the card read "Edited"? → A: No. Nothing in the card changed. The activity log does record who pressed it. (assumed)
- Q: What if it is pressed twice on the same day? → A: The second press succeeds and changes nothing, and nothing is logged again. (assumed)
- Q: Which cards are left out? → A: Events, reminders and surveys. They have their own dates and end by themselves, so "still correct after six months" has no meaning for them. They have no "Still correct" and are never in the list. (assumed)
- Q: Where is "Still correct" on a card? → A: In the card's own actions: directly on the bar when the card is due (as "Check again" is for a flagged link), otherwise in "More actions". When a card has another action on the bar already, it is in "More actions". (assumed)
- Q: Where do members see the date? → A: On the card in lists and on its page, on its own line, and among the dates in the full view. The one-card-at-a-time Browse view shows content only, so there it is in the full view. (assumed)
- Q: Will the list be long on the first day? → A: Yes, in a deck older than six months: every card published more than six months ago is due, because nothing has been checked yet. That is what "falling back to publish date" asks for. The list has no count or badge, so it doesn't nag. (assumed)
- Q: Can "Still correct" be undone? → A: No. A press on the wrong card is corrected by nothing worse than a later check; an undo would need a way to set an earlier date, which is out of scope. (assumed)
- Q: Is the date the day of the server or of the person? → A: The server's, in UTC. In the first or last hours of a month a person far from UTC can see the neighbouring month. (assumed)

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Confirm a card and let readers see it (Priority: P1)

A publisher reads the plumber's card, knows the number still works, and presses "Still correct". From then on members, and visitors of a public deck, see "Last checked December 2026" on the card.

**Why this priority**: it is the date itself. The import and the list only feed it.

**Independent Test**: press "Still correct" on a published card in a public deck. See the month on the card as a member and on its public page as a visitor. Edit the title and see that the month stays.

**Acceptance Scenarios**:

1. **Given** a published card with no check date, **When** anyone looks at it, **Then** nothing about checking is shown.
2. **Given** a member who may publish, **When** they press "Still correct", **Then** the card shows "Last checked" with the current month, and a short message confirms it.
3. **Given** a card with a check date in a public deck, **When** a visitor opens its public page, **Then** they see the same month, in the deck's language, and nothing about who checked it.
4. **Given** a card with a check date, **When** someone edits, archives and restores it, **Then** the check date is unchanged.
5. **Given** a card someone just marked as still correct, **When** members look at it, **Then** it does not read as edited because of that.
6. **Given** a member who may not publish, **When** they look at a card's actions, **Then** "Still correct" is not there, and asking the server directly is refused.

---

### User Story 2 - Work through the cards to check (Priority: P2)

A publisher opens "Cards to check" from the deck's view menu. The card that has gone longest without a check is first. They confirm it, it leaves the list, and they go on to the next, or open one and correct it.

**Why this priority**: without the list, dates are renewed only by accident.

**Independent Test**: with cards checked 7, 8 and 5 months ago and one never checked but published a year ago, see the year-old one first, then 8, then 7, and not the one from 5 months ago. Press "Still correct" on the first and see it leave.

**Acceptance Scenarios**:

1. **Given** published cards, **When** a publisher opens the list, **Then** it holds exactly those whose check date, or publish date when they have none, is more than six months ago, oldest first.
2. **Given** a card in the list, **When** it is marked as still correct, **Then** it leaves the list without a reload.
3. **Given** a card in the list, **When** it is only edited, **Then** it stays in the list.
4. **Given** nothing is due, **When** the list is opened, **Then** the page says so.
5. **Given** a member who may not publish, **When** they open the deck's view menu, **Then** the list is not offered, and asking the server directly is refused.
6. **Given** events, reminders, surveys, proposals, archived and deleted cards, **When** the list is opened, **Then** none of them is in it, however old.

---

### User Story 3 - Import notes with their real age (Priority: P2)

An owner imports old notes and states the month the information is from. The cards arrive as proposals as always. Once published they show that month, and the old ones are at once among the cards to check.

**Why this priority**: imported notes are where stale facts come from, and publishing them today makes them look new.

**Independent Test**: import a sections file and a CSV with `as-of` months, publish the proposals, and see each month on its card. Import one with `as-of: 2026-13` and see that row refused with the reason.

**Acceptance Scenarios**:

1. **Given** a sections file whose card has `as-of: 2024-05`, **When** it is imported and published, **Then** the card shows "Last checked May 2024".
2. **Given** a CSV with an `as-of` column, **When** it is imported, **Then** each row takes its own month, and rows with an empty cell have none.
3. **Given** a month that is malformed, in the future or before 2000, **When** the preview is shown, **Then** that row is marked with the reason and is not sent; a request that skips the preview is refused by the server.
4. **Given** a published card with "as of" May 2024, **When** a publisher opens the cards to check, **Then** it is in the list.
5. **Given** an imported proposal that updates an existing card, **When** it is applied, **Then** the card takes the proposal's month if it has one and otherwise keeps its own.
6. **Given** any other way of adding a card (the editor, a share, email), **When** a check date is sent with it, **Then** it is not accepted.

### Edge Cases

- **Exactly six months**: a card is due once more than six calendar months have passed.
- **"As of" the current month**: accepted; it is stored as the first of that month and never as a future moment.
- **Reader west or east of UTC**: sees the same month as everyone else.
- **Two publishers press at the same moment**: both succeed; the card has today's date and the activity log has one line.
- **Card changed state meanwhile**: pressing on a card that has been archived, or is still a proposal, is refused with the usual message. On a deleted or unreadable card it is "not found".
- **Access**: the list shows only cards in categories the publisher can see.
- **Offline**: "Still correct" stays visible but explains that it needs a connection, like other actions. The list shows as last loaded.
- **Cards stored on a device before this feature**: have no such date yet and show nothing.
- **Personal decks**: work the same; the owner may publish, so has the action and the list.
- **Many cards**: the list loads in parts, like other lists. Cards leaving it while it is read never cause others to be skipped or repeated.
- **Hebrew decks**: the card line, the action, the messages and the public page are in Hebrew. The view menu's names are English today, and the new one follows.
- **Stored public pages**: a visitor sees the new month right after the press, not when a stored copy expires.

## Requirements _(mandatory)_

### Functional Requirements

**The date**

- **FR-001**: A card MUST be able to carry a last-checked date, separate from its publish date. It is empty unless FR-004, FR-008 or FR-011 set it; every card that exists today stays empty.
- **FR-002**: The date MUST be shown, as month and year in UTC, to every member who can read the card (on the card in lists, on its page and in the full view) and to visitors on the card's public page. When it is empty, nothing MUST be shown in its place.
- **FR-003**: Creating, editing, publishing, archiving, restoring, deleting or bringing back a card, and checking its link, MUST NOT set or change the date. Requests that try to set it through those routes, or through a share, MUST NOT have that effect.

**Still correct**

- **FR-004**: A member with the right to publish in the deck MUST be able to mark a published card as still correct, which sets its last-checked date to now. Everyone else MUST be refused by the server, whatever the app shows.
- **FR-005**: The action MUST NOT exist for events, reminders and surveys, nor for proposed, archived and deleted cards.
- **FR-006**: Marking a card MUST NOT change its text, its publish date or its "Edited" date.
- **FR-007**: Each mark MUST be recorded in the deck's activity log with who and when, in the same step as the change. A second mark on the same UTC day MUST succeed without changing or recording anything.

**Import**

- **FR-008**: An import MUST accept an "as of" month per card, in sections files and CSV files, in the app and in the command-line import. The card's last-checked date becomes the first day of that month.
- **FR-009**: A month that is not written as `YYYY-MM`, lies in the future or is before January 2000 MUST be reported on its row before sending, and MUST be refused by the server if sent anyway. The server alone turns the month into a date.
- **FR-010**: The date MUST travel with the proposal and be kept when it is published.
- **FR-011**: When a proposal is applied to an existing card, its date MUST replace the card's if it has one and the card is of a type FR-005 allows; otherwise the card's MUST stay.

**Cards to check**

- **FR-012**: Members with the right to publish MUST have a "Cards to check" list per deck, offered in the deck's view menu next to "Links to check". Everyone else MUST NOT be offered it and MUST be refused by the server.
- **FR-013**: The list MUST hold exactly the published cards, of the types FR-005 allows and in categories the member can see, whose last-checked date (or publish date when empty) is more than six months ago, oldest first.
- **FR-014**: Every due card MUST be reachable however many there are, without loading them all at once, with none skipped or repeated when cards leave the list meanwhile.
- **FR-015**: A card marked as still correct MUST leave the list without a reload. An empty list MUST say that nothing is due.
- **FR-016**: There MUST NOT be a count, badge, mail or notification about due cards.

**Privacy**

- **FR-017**: Public pages and public answers MUST show only the date. Who checked a card, and that a card is due, MUST NOT be visible to visitors.

**Freshness of public pages**

- **FR-018**: After a mark, the card's public page MUST show the new month on the next visit.

### Key Entities

- **Last-checked date**: a moment on a card, or nothing. Set by an import or by "Still correct".
- **Cards to check**: a view of the deck's cards worked out from that date and the publish date. Never stored.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A publisher confirms a card in the "Cards to check" list with one press, and works through ten in under a minute when nothing needs correcting.
- **SC-002**: A reader can tell from the card alone, without opening anything, in which month it was last checked.
- **SC-003**: For any set of cards, the list holds every due card exactly once and no card that is not due.
- **SC-004**: Every imported card with an "as of" month shows exactly that month, in every time zone.
- **SC-005**: No card that existed before the feature shows a last-checked date until someone confirms it.
- **SC-006**: The card line and the public line fit a 360 px wide phone without sideways scrolling, in English and Hebrew.

## Assumptions

- Six months is fixed in the product and not a deployment setting, as the description asks. Changing it is a release.
- Members who may publish are the ones whose word counts, so the import and the button use that right and no new one is added.
- The deck activity log is where owners and maintainers look up who confirmed a card.
- The date is about a card, not a person. The person appears only in the activity log, which already has its own rules for closed accounts.

## Open Questions (BLOCKING)

None.
