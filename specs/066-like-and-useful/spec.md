# Feature Specification: Like and useful

**Feature Branch**: `066-like-and-useful`

**Created**: 2026-12-23

**Status**: Draft

**Input**: "Like and useful (community-go-list.md Track F, PLAN.md Phase 14.1)"

## Background

Someone who adds a card to a shared or communal deck gets no sign that it helped anyone, and a reader has no quick way to say thanks. PLAN.md Phase 14 asks for positive-only feedback: each card has two buttons, "like" and "useful". There is no dislike or downvote, and counts never go below zero.

**What exists and stays**:

- **Favorites** are a private bookmark: only the member sees their own, and nobody sees a total. They are unchanged. A reaction is the opposite: a public signal inside the deck, shown as a total.
- **Report a problem** (064) carries the negative signal, privately, to the people who curate the deck.
- **Surveys** (056) collect answers to a question. Reactions are not a survey and have no deadline or results view.

**Out of scope**: reactions or totals for visitors without a membership, on public pages or in link previews; sorting, ranking, filtering or recommending cards by reactions; a list of who reacted; notifications about reactions; reaction statistics or a curator report; a per-deck switch to turn reactions off; other kinds of reaction (emoji, stars, dislike); reactions on anything but cards; discussion threads (Phase 14.3).

## Clarifications

### Session 2026-12-23

- Q: Which decks have reactions? → A: Shared and communal decks. Personal decks never. This is the 064 rule. (assumed)
- Q: Who can react: members only, or visitors on public pages too? → A: Members of the deck only, in any role. PLAN.md's phase intro (Nov 11) said "members and visitors"; the later go-list stage 5 (Nov 16) says any interaction needs a registered user. The later statement is taken as the intent, and the PLAN.md intro is corrected with this spec. A signed-in person who is not a member of the deck counts as a visitor here. (assumed)
- Q: Who sees the totals? → A: Every member who can see the card. Visitors do not; showing totals on public pages can be added later without changing stored data. (assumed)
- Q: Do totals affect search, order or recommendations? → A: No. (assumed)
- Q: Can a reaction be undone? → A: Yes, at any time while the card can be read, by pressing the same button again. (assumed)
- Q: Can anyone see who reacted? → A: No. Members, curators and the card's author see totals only. Each member sees which reactions are their own. (assumed)
- Q: Are the two kinds exclusive? → A: No. A member can give a card one like and one useful. (assumed)
- Q: Can people react to their own card? → A: Yes. Blocking it would add a rule and a message for little gain. (assumed)
- Q: What happens to reactions when a member leaves or is removed? → A: They stay in the totals. If the person comes back, they see their own reactions again. Erasing an account removes its reactions. (assumed)
- Q: Is there a limit on how often a member can react? → A: No. A member can hold at most two reactions per card, so repeating adds nothing to the totals or to what is stored. Unusual volume is watched instead. (assumed)
- Q: Where are the buttons? → A: In a row of their own on the card, not in the card's action bar, which is full on phones. Both keep their word next to the icon, so they can't be confused with Favorite. (assumed)
- Q: What happens offline? → A: Totals show as last loaded. The buttons stay visible, do nothing, and say that they need a connection, as other server actions do. (assumed)

## User Scenarios & Testing _(mandatory)_

### User Story 1 - A member reacts to a card (Priority: P1)

A member reading a card in a shared or communal deck presses "Like" or "Useful". The button shows as pressed and the total goes up by one. Pressing again takes the reaction back.

**Why this priority**: it is the feature. Without it there is nothing to show.

**Independent Test**: as a reader of a communal deck, press Useful on a card, reload, and see it pressed with a total of 1. Press again, reload, and see it not pressed with no total.

**Acceptance Scenarios**:

1. **Given** a published card with no reactions in a shared or communal deck, **When** a member in any role presses "Useful", **Then** "Useful" shows as pressed with a total of 1, and "Like" is unchanged.
2. **Given** a member who has reacted, **When** they press the same button again, **Then** their reaction is removed and the total goes down by one, never below zero.
3. **Given** a member who has liked a card, **When** they press "Useful", **Then** both show as pressed.
4. **Given** the same request sent twice (two devices, or a retry), **When** both arrive, **Then** the member has one reaction of that kind and the total counts it once.
5. **Given** the server refuses or cannot be reached, **When** the member presses a button, **Then** the button and total go back to what they were.
6. **Given** the member is offline, **When** they press a button, **Then** nothing changes and the button explains that it needs a connection.
7. **Given** a card in a personal deck, **When** its owner reads it, **Then** there are no reaction buttons or totals.

---

### User Story 2 - Members see how a card was received (Priority: P2)

Everyone who can read a card in the deck sees how many people liked it and how many found it useful, wherever they read the card.

**Why this priority**: the total is what gives the author and other readers the signal. It needs US1 to have something to show.

**Independent Test**: have three members react to one card, then open it as a fourth member in the list, Browse, search results and the card page, and see the same totals and no names.

**Acceptance Scenarios**:

1. **Given** two likes and one useful from other members, **When** a member reads the card in the list, in Browse, in search results or on its page, **Then** they see "Like 2" and "Useful 1", neither pressed.
2. **Given** a kind with no reactions, **When** the card is shown, **Then** that button has no number.
3. **Given** a card with reactions, **When** an owner, a maintainer or the card's author reads it, **Then** they see the same totals as everyone else and no way to see who reacted.
4. **Given** a Hebrew deck, **When** a member reads a card, **Then** both buttons are in Hebrew and laid out right to left.
5. **Given** a public communal deck, **When** a visitor reads the card on its public page, **Then** there are no reaction buttons and no totals, and none are present in what the page or the public API returns.

---

### User Story 3 - A member's reactions are their own data (Priority: P3)

A member finds their reactions in their account export, and they disappear when the account is erased.

**Why this priority**: required by the privacy rules for any new personal data, but nobody uses it day to day.

**Independent Test**: react to two cards, download the export and find both; erase the account and see the totals drop.

**Acceptance Scenarios**:

1. **Given** a member with reactions, **When** they export their account, **Then** the export lists each reaction with its deck, card title and kind, for cards they can still read.
2. **Given** an account that is closed but not yet erased, **When** others read the cards, **Then** the totals are unchanged.
3. **Given** an erased account, **When** others read the cards, **Then** its reactions are no longer counted.

### Edge Cases

- **Card edited after reactions**: they stay. An edit does not reset them, and a reaction does not change the card's "edited" time, history or position in any list.
- **Card archived or deleted**: it shows no reactions and takes none. Restoring or undeleting it brings the earlier reactions back. Permanent deletion removes them.
- **Proposed card or unrevealed reminder**: no buttons and no totals until it is published or revealed.
- **Card the member cannot see** (not a member, private category, unknown card): the answer is the same "not found" as for reading it, so a reaction reveals nothing.
- **Member loses access**: they can no longer add or remove reactions there; what they gave stays in the totals.
- **Very small deck**: with two members, a total of 1 that is not yours tells you whose it is. This is accepted; no feature shows it by name.
- **Two members react at the same moment**: both count.
- **Rapid presses**: a button ignores presses while its last one is being saved, so the shown state always ends equal to the stored one.
- **Copy of data already on the device from before this feature**: cards show without the row until they are next loaded.

## Requirements _(mandatory)_

### Functional Requirements

**Reacting**

- **FR-001**: A member of a shared or communal deck, in any role, MUST be able to add a "like" and a "useful" reaction to any published card they can read, each independently of the other.
- **FR-002**: A member MUST have at most one reaction of each kind per card. Adding one that exists, or removing one that doesn't, MUST succeed and change nothing.
- **FR-003**: A member MUST be able to remove their own reaction, and only their own.
- **FR-004**: Reactions MUST NOT be possible on cards in personal decks, or on proposed, archived, deleted or unrevealed cards. The answer MUST be the same "not found" as for a card the person cannot read.
- **FR-005**: There MUST be no negative reaction, and a total MUST never be below zero.

**Showing**

- **FR-006**: Every member who can read an eligible card MUST see both totals and which of their own reactions are set, in the deck list, Browse, the full view, search results and the card page.
- **FR-007**: A total of zero MUST show no number.
- **FR-008**: No member, curator or author may see who reacted, in the app or in anything the service returns to them.
- **FR-009**: Public pages, public search, the public API and link previews MUST NOT contain reactions or totals.
- **FR-010**: Each button MUST show its word beside its icon at every screen width, expose its pressed state to assistive technology, and be distinct from Favorite in icon and wording. The words MUST follow the deck's language (English, Hebrew).
- **FR-011**: A press MUST show its effect at once and be undone on screen if saving fails. Offline, the buttons MUST stay visible, not act, and say why.

**Staying separate**

- **FR-012**: A reaction MUST NOT change the card's content, edit time, history, search ranking, position in any list, or the deck's activity log or export, and MUST NOT notify anyone.

**Lifecycle and privacy**

- **FR-013**: Reactions MUST survive edits, archiving and restoring, deleting and undeleting, and MUST be removed when the card is permanently deleted.
- **FR-014**: Reactions MUST stay counted when a member leaves or is removed, or while an account is closed but not erased, and MUST be removed when the account is erased.
- **FR-015**: A member's account export MUST list their reactions (deck, card title, kind) on cards they can still read.

**Accountability**

- **FR-016**: Each added, removed and refused reaction MUST be recorded as a decision with its outcome and reason, holding ids only. A repeat that changes nothing is not a decision. Unusual volume from one person and an unusual share of refusals MUST be watched.

### Key Entities

- **Reaction**: one member's "like" or "useful" on one card, and when it was given. At most one per member, card and kind.
- **Reaction totals**: per card and kind, how many reactions exist and whether the viewer's own is among them. Always worked out from the reactions, never stored.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A member can react to the card in front of them with one press, and sees the result in under 0.2 seconds.
- **SC-002**: After any sequence of presses, retries and simultaneous reactions, 100% of totals equal the number of members holding that reaction.
- **SC-003**: No total, reaction or reacting person appears in any public page, public answer or link preview, and no reacting person appears in any member's view.
- **SC-004**: Opening a list of 20 cards takes no noticeably longer than before: the added wait is under 50 ms.
- **SC-005**: Both buttons can be found, understood and operated by keyboard and screen reader, in English and Hebrew, on a 360 px wide phone without wrapping out of the card.

## Assumptions

- The two kinds are fixed. A third would be a new decision.
- Reactions are a light signal, so no confirmation, message or undo notice follows a press.
- Totals refresh when the card is next loaded; live updates from other members are not needed.
- Totals are expected in the tens to hundreds, so numbers are shown in full.
- The operator's decision log holds member and card ids for a limited time, as for every other decision; it is not visible in the app.

## Open Questions (BLOCKING)

None.
