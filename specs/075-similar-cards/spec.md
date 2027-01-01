# Feature Specification: Similar cards

**Feature Branch**: `075-similar-cards`

**Created**: 2027-01-01

**Status**: Draft

**Input**: User description: "lets design a "similar" cards feature. For user the feature helps find more relevant content similar to a card they're seeing (open or in browse mode). From platform perspective it increases engagement. Especially in browse mode this should feel intuitive and help jump immediately to similar cards while also being able to go back to the place in the browse user started from. In case there are no relevant similar cards, nothing is shown - user should never see something like "no similar cards found". It should feel fluent, that the system recognized from the content that user looks at a "recommended lawyer" and suggest another lawyer, or an accountant but not a baker or locksmith. If user looking at relocation related manual, another relocation content could be useful, etc."

## Clarifications

### Session 2027-01-01

- Q: How does a reader in Browse reach similar cards? / A: A small "Similar" button floating just above the action bar, shown only when there is something behind it. Not a swipe, not a list, and not an entry in the card's menu. (assumed)
- Q: Can a reader go from a similar card to cards similar to that one? / A: Not in Browse: one step back must always mean the starting card. On card pages yes, because each card is its own page with its own Back. (assumed)
- Q: What if no strictness setting meets SC-002 on the labelled set? / A: The feature is not released with a weaker target. Work stops and the measurements go to the maintainer. (assumed)
- Q: Do suggestions come from other decks the reader belongs to? / A: No, only from the card's own deck. (assumed)
- Q: How many suggestions? / A: Up to five. (assumed)
- Q: Do visitors and public pages get suggestions? / A: No, signed-in readers only in this version. (assumed)
- Q: Are reminders, events and surveys suggested? / A: No, they are tied to a moment or a question. They can be the card suggestions are made for. (assumed)
- Q: Are drafts and proposals given suggestions? / A: No, only published cards. (assumed)
- Q: Is there a "Similar" button inside the full view? / A: No. The reader closes the full view and finds it in Browse. (assumed)
- Q: What does a small or large screen change? / A: Nothing: the same button, place and words on both; only the word may never wrap. (assumed)
- Q: Does the button show together with Browse's "That card isn't available here" notice? / A: No, they share a place; the button waits until the notice is gone. (assumed)
- Q: May the operator's records show which suggestions a person was offered? / A: No. The records say that a lookup found something or why it did not, without naming the person, because they would otherwise become a list of what each person read. (assumed)
- Q: Can a deck owner or reader turn the feature off? / A: No setting in this version. (assumed)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Jump to similar cards from Browse and come back (Priority: P1)

Maya swipes through the cards of a community deck and stops at a recommended lawyer. A small "Similar" button appears near the bottom of the screen. She taps it and is at once looking at another lawyer, in the same full-screen swiping view she already knows. She swipes once more and sees an accountant. One Back puts her on the first lawyer, in the same category, exactly where she was, and she keeps swiping from there.

**Why this priority**: Browse is where the request puts the weight, and where finding a related card is hardest today: leaving the stack to search means losing your place. Getting back safely is what makes the jump worth trying.

**Independent Test**: In a deck with two lawyers, an accountant and a baker, open Browse on a lawyer, tap Similar, check the cards offered, go back, and check that the same card and category are on screen and that the next swipe goes to the card that followed it before.

**Acceptance Scenarios**:

1. **Given** a member browsing a deck rests on a card that has similar cards, **When** the card settles, **Then** a "Similar" button appears without moving anything else on the screen.
2. **Given** the "Similar" button is showing, **When** the member activates it, **Then** the first similar card fills the reading area straight away, with no list or loading step in between, and it is clear that these are similar cards and how to return.
3. **Given** the member is looking at similar cards, **When** they swipe, **Then** they move through the rest of the suggestions, best match first, and the last one ends the run without moving on into the deck.
4. **Given** the member has moved through any number of similar cards, **When** they go back once (the on-screen button, the device's Back, or Escape), **Then** they are on the card they started from, in the same category, and the cards before and after it are the same as before.
5. **Given** the member is looking at a similar card, **When** they mark it as a favourite, share it or open its full view, **Then** it works as it does in Browse, and closing the full view returns to that similar card.
6. **Given** the member browses inside one category, **When** they open similar cards, **Then** the suggestions may come from any category of the deck they can see.

---

### User Story 2 - Only good suggestions, otherwise nothing (Priority: P1)

Suggestions are close to what the card is about. From a lawyer, Maya is offered another lawyer or an accountant, never a baker or a locksmith, even if all four are filed under "Professionals". From a relocation guide she is offered other relocation content. When a card has nothing close enough, the screen looks exactly as it does today.

**Why this priority**: One silly suggestion teaches people to ignore the button. The feature is only useful if its presence means "there is something good here".

**Independent Test**: Run a fixed, labelled set of cards (professionals of several kinds, relocation content, unrelated cards, in English and Hebrew) and compare what is suggested for each with the labels.

**Acceptance Scenarios**:

1. **Given** a deck with two lawyers, an accountant, a baker and a locksmith, **When** a member views a lawyer, **Then** the other lawyer is suggested first, the accountant may follow, and neither the baker nor the locksmith is suggested.
2. **Given** a deck with several relocation cards among others, **When** a member views a relocation guide, **Then** other relocation cards are suggested and unrelated cards are not.
3. **Given** a card with nothing close enough, **When** a member views it in Browse or on its own page, **Then** there is no button, section, heading, empty space or message about similar cards.
4. **Given** suggestions cannot be worked out (the reader is offline, the lookup fails, the card was only just added, or the installation has no meaning-based search), **When** a member views a card, **Then** the result is the same as having none, with no error and no loading sign.

---

### User Story 3 - Carry on reading from an open card (Priority: P2)

Daniel opens a relocation guide from a link a friend sent. Under the card he sees "Similar cards" with a few other relocation cards. He opens one, reads it, and goes back to the guide.

**Why this priority**: An open card is a dead end today except for the link to its deck. It is the simpler half and delivers value even without Browse.

**Independent Test**: Open a card with known neighbours directly by its address, check the list under it, open one and go back.

**Acceptance Scenarios**:

1. **Given** a member opens a published card that has similar cards, **When** the page has settled, **Then** a "Similar cards" list is shown after all other content of the page, so nothing above it moves.
2. **Given** the list is showing, **When** the member picks a card, **Then** that card opens as its own page, and the device's Back returns to the first card.
3. **Given** the member came to the first card from the deck or from Saved, **When** they have followed a suggestion, **Then** the page's own back link still leads to where they came from.

---

### User Story 4 - Know whether it helps (Priority: P3)

The product owner can see how often people open similar cards, from Browse and from an open card, to judge whether the feature increases engagement.

**Why this priority**: Engagement is the platform's reason for the feature, but readers get the full value without the measurement.

**Independent Test**: With usage statistics allowed, open similar cards from both places and check that each is counted once; with them refused, check that nothing is sent.

**Acceptance Scenarios**:

1. **Given** a member who allowed usage statistics, **When** they open similar cards in Browse or follow one from an open card, **Then** one event is recorded, saying only which of the two places it came from.
2. **Given** a member who has not allowed usage statistics, **When** they do the same, **Then** nothing is recorded.

### Edge Cases

- **Exactly one suggestion**: shown like any other; the similar view has one card and no further swipe.
- **Fast swiping**: cards passed without resting never show the button and cause no work. If the reader leaves a card before its suggestions are known, they never appear on the next card.
- **A suggestion is deleted, archived or hidden while the similar view is open**: acting on it behaves as it does in Browse today; the reader's starting place is unaffected.
- **The reader archives or deletes the suggestion they are looking at**: it leaves the run; if it was the last one, the reader is back at the starting card.
- **Cards the reader may not see** (private categories, unrevealed reminders, drafts, proposals, archived cards): never suggested, and nothing (a count, a gap, a message) hints that they exist.
- **Near-identical cards**: both may be suggested; duplicates are handled by the existing review tools, not hidden here.
- **The card was just edited**: suggestions may reflect the earlier text for a short while.
- **Reload in the similar view**: the reader is either in the similar view again or on the starting card, never somewhere else in the deck.
- **The reader opens the similar view and loses the connection**: the cards already loaded stay readable.
- **First-run hint or another panel is open**: the button waits until it is closed.
- **Hebrew deck or reader**: text, direction and placement follow the same rules as the rest of the screen; suggestions may cross languages when the subject matches.
- **Very small screens and large text**: the button never covers the card's main actions and never wraps onto two lines.

## Requirements *(mandatory)*

### Functional Requirements

**Choosing suggestions**

- **FR-001**: For a published card, the system MUST offer up to five other cards from the same deck whose content is about the same or a closely related subject, best match first.
- **FR-002**: The system MUST judge similarity from what the cards say, not only from the category they share: sharing a category alone MUST NOT make two cards similar.
- **FR-003**: The system MUST offer nothing when no card is close enough. It MUST NOT fill the list with weaker matches.
- **FR-004**: The strictness of "close enough" MUST be set by measuring against a labelled set of cards that includes the examples in the request (lawyer, accountant, baker, locksmith, relocation content) in English and Hebrew, and MUST meet SC-002 before the feature is released.
- **FR-005**: Suggestions MUST include only published cards that the reader could open at that moment, by the same rules as the deck's own lists. The card itself MUST NOT be among them.
- **FR-006**: Time-bound and one-off cards (reminders, events and surveys) MUST NOT be suggested. They may still be the card that suggestions are made for.
- **FR-007**: Nothing in the answer or on screen MUST reveal that a card the reader may not see exists.
- **FR-008**: Viewing suggestions MUST NOT send card content or anything about the reader to an outside service.

**Showing nothing**

- **FR-009**: When there are no suggestions, for any reason, the reader MUST see no button, section, heading, placeholder, loading sign, reserved space, message or error.
- **FR-010**: The entry point MUST appear only once at least one suggestion is ready to be shown, and its appearance MUST NOT move other content.

**Browse**

- **FR-011**: When a card with suggestions settles in Browse, a "Similar" button MUST appear, reachable with the thumb on a phone, by pointer and by keyboard. It MUST NOT cover the card's actions.
- **FR-012**: Activating it MUST show the first suggestion at once in the same swiping view, with a visible label saying these are similar cards and a visible way back.
- **FR-013**: Going back once from the similar view, by any means the device offers, MUST return to the exact card and category the reader started from, with the same neighbours and order, however many suggestions they moved through.
- **FR-014**: Opening similar cards MUST NOT change the place Browse remembers for the reader.
- **FR-015**: In the similar view a card MUST offer the same actions as in Browse, including its full view; closing the full view MUST return to that suggestion.
- **FR-016**: The similar view MUST NOT itself offer a further "Similar" button, so that one step back always returns to the start.
- **FR-017**: Screen-reader users MUST be told when the similar view opens, which card of how many they are on, and when they are back.

**Open card**

- **FR-018**: The page of a published card MUST show its suggestions as a list titled "Similar cards" after all other content. Each entry MUST show the card's title and type.
- **FR-019**: Choosing an entry MUST open that card's page; the device's Back MUST return to the previous card, and the page's own back link MUST keep leading to where the reader first came from.

**Who and where**

- **FR-020**: Suggestions MUST be available to every signed-in person who can read the deck, in personal, shared and communal decks, including on a deck's own domain.
- **FR-021**: Visitors who are not signed in, and public pages, MUST NOT get suggestions in this version.
- **FR-022**: All text MUST be available in English and Hebrew, following the language rule of the screen it is on.

**Measuring**

- **FR-023**: For people who allowed usage statistics, the system MUST record each opening of the similar view and each suggestion followed from an open card, saying only which of the two it was. The record MUST NOT add which cards, which deck, or the card's subject. What goes with every usage event today (the member, the kind of screen and the site's address) goes with this one too; on a deck's own domain that address is the deck's.
- **FR-024**: The text asking for permission to collect usage statistics MUST stay true with this addition.

**Operating it**

- **FR-025**: Each lookup MUST leave an operator record of whether suggestions were found and, if not, why (nothing close, card not processed yet, meaning-based search off). The record MUST NOT identify the reader.

### Key Entities

- **Suggestion list**: for one card and one reader, the ordered list of up to five other cards of the same deck. Worked out when needed and never stored for the reader.
- **Starting place**: the card and category the reader was on in Browse when they opened similar cards.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From a settled card in Browse, a reader reaches a similar card with one tap and is back at the starting card with one more, in 100% of tested cases, whatever number of suggestions they moved through.
- **SC-002**: On the labelled set, at least 90% of suggested cards are labelled as related to the card shown; no card labelled as unacceptable (a baker or locksmith for a lawyer) is suggested; and at least 80% of the cards that have a closely related card get at least one suggestion.
- **SC-003**: In 100% of tested cases with no suggestions (none close enough, offline, failure, not yet processed), the screen is identical to the screen without the feature.
- **SC-004**: On a normal mobile connection the button or list appears within one second of the card settling in at least 95% of cases, and tapping it shows the first suggestion with no visible wait.
- **SC-005**: No card that a reader could not open is ever suggested to them, across every role and card state tested.
- **SC-006**: In the first 30 days after release, among people who allow usage statistics, similar cards are opened in at least 10% of visits that include Browse. This is a target to judge the feature by, not a condition for release.

## Assumptions

- Suggestions stay within one deck. Suggesting across decks raises questions of access and expectation that the request does not ask for.
- Most decks are small to medium (tens to a few thousand cards), so many cards will rightly have no suggestions.
- The installation already works out what cards are about for its meaning-based search. Installations without it simply do not show the feature.
- The suggestions are made from the card alone, not from who the reader is or what they read before.
- No way to turn the feature off per deck or per person is needed in this version: it is quiet, and shows nothing the reader could not already open.
