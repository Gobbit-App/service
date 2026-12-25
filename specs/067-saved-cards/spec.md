# Feature Specification: Saved cards

**Feature Branch**: `067-saved-cards`

**Created**: 2026-12-25

**Status**: Draft

**Input**: User description: "A user-level filter view (bookmarks, or a modern term with the same meaning) that crosses decks and categories, so a person finds cards regardless of where they come from, similar to collections on Instagram: liked cards, useful cards, bookmarked cards. All three are the same kind of label: card, person, label. Liked and useful are system labels that cannot be changed or removed. Custom labels can come later if feedback asks for them."

## Background

A member of several decks who remembers "that plumber I marked" has to remember which deck it was in. Favorites are listed one deck at a time, and the likes and useful marks of [`066-like-and-useful`](../066-like-and-useful/spec.md) are not listed anywhere. This feature adds one page, **Saved**, that lists every card the member has marked, from all their decks.

**What exists and stays**:

- **Favorites** (the star) are the private bookmark. They already record which member marked which card. The Favorites view inside each deck stays.
- **Like and Useful** (066) record the same thing with a kind, and add a total that other members see. This feature depends on 066 and changes none of its rules. 066 leaves out filtering a deck's cards by reactions; Saved is different, because it lists only the member's own marks, to that member.

So the three labels already exist as card + person + label. This feature adds a way to read them, not a new way to mark cards.

**Out of scope**: custom labels or named collections; renaming, hiding or reordering the three labels; sharing a Saved list or showing it to anyone else; notes on a saved card; searching or sorting inside Saved; filtering Saved by deck, category or card type; marking or unmarking cards from the list; Saved for visitors without an account; counts or notifications.

## Clarifications

### Session 2026-12-25

- Q: What is the view called? → A: "Saved". It is the word people know from Instagram and similar apps, and it covers all three labels. "Bookmarks" and "Favorites" each name only one of them, "Collections" suggests groups the member creates (kept free for custom labels), and "Library" says little. (assumed)
- Q: Is "bookmarked" a new label? → A: No. It is the existing Favorite (the star), under its current name. A second private bookmark beside the star would do the same job twice. (assumed)
- Q: What does "cannot be changed or removed" mean for Liked and Useful? → A: The labels themselves are fixed: nobody can rename, delete or add one. A member can still take back their own mark on a card, as 066 allows. The same holds for Favorites. (assumed)
- Q: What about a deck that lives on its own custom domain (062)? → A: On the main domain its saved cards are listed with title, type and deck, as the deck list already shows such decks, and opening one goes to the deck's domain through the existing hand-off. On the deck's domain, Saved lists only that deck's cards, because a session there reaches only that deck. (assumed)
- Q: What does an entry show? → A: A short row (title, card type, deck, the member's labels) that opens the card, not the whole card. Marks are changed on the card itself. (assumed)
- Q: In what order? → A: Most recently marked first. (assumed)
- Q: Where is it opened from? → A: The menu in the bottom bar, on every page that has the bar, so it doesn't depend on the current deck. The bar itself has no room on phones. (assumed)
- Q: Can a card the member has just lost still show? → A: Yes, briefly. Access is checked each time the list is loaded, and the device keeps the last loaded list until the fresh one arrives, or while offline. Deck pages work the same way. (assumed)
- Q: What language is the page in? → A: English, like other pages outside a deck. The menu entry follows the deck it is shown in. (assumed)

### Session 2026-12-26

- Q: Where does the member land after archiving or deleting a card they opened from Saved? → A: Back in Saved with the same filter, where Undo is offered. A card opened any other way still leads to its deck.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Find a marked card without knowing its deck (Priority: P1)

A member opens Saved from the menu and sees the cards they favorited, liked or found useful in all their decks, the latest first. Each row names the deck it comes from. They tap one and land on the card.

**Why this priority**: it is the feature.

**Independent Test**: as a member of two decks, favorite a card in one and mark a card useful in the other. Open Saved from either deck, see both with their deck names, and open each.

**Acceptance Scenarios**:

1. **Given** a member who marked cards in several decks and categories, **When** they open Saved, **Then** all those cards are in one list, most recently marked first, each with its title, card type, deck name and the member's own labels on it.
2. **Given** a card the member has favorited and liked, **When** they open Saved, **Then** it is listed once, showing both labels.
3. **Given** a listed card that opens on the same domain, **When** the member opens it and goes back, **Then** they return to Saved with the same filter.
4. **Given** a member who has marked nothing, **When** they open Saved, **Then** the page says so and explains how to mark a card.
5. **Given** another member of the same deck, **When** they open their own Saved, **Then** nothing in it reveals what anyone else has marked.

---

### User Story 2 - Narrow the list to one label (Priority: P2)

The member switches between All, Favorites, Liked and Useful.

**Why this priority**: the full list is already useful; the filter matters as it grows.

**Independent Test**: mark three cards, one per label, and see exactly one under each filter and three under All.

**Acceptance Scenarios**:

1. **Given** cards with different labels, **When** the member picks "Useful", **Then** only cards they marked useful are listed, ordered by when they marked them useful.
2. **Given** a filter with no cards, **When** it is picked, **Then** the page names that label and explains how a card gets it.
3. **Given** a chosen filter, **When** the member reloads the page or opens its address again, **Then** the same filter is on.
4. **Given** any member, **When** they look at the filters, **Then** there is no way to rename, remove or add one.

---

### User Story 3 - The list follows the member's access and marks (Priority: P2)

Saved shows only what the member can read now, and only what is still marked.

**Why this priority**: marks outlive access (066 keeps them when someone leaves a deck), so without this rule the page would leak titles from decks the member can no longer open.

**Independent Test**: mark a card, lose access to its deck, and see it gone from Saved. Regain access and see it again.

**Acceptance Scenarios**:

1. **Given** a saved card, **When** the member leaves or is removed from its deck, or the card moves to a category they can't see, **Then** it is not in Saved and nothing hints that it was.
2. **Given** a saved card, **When** it is archived or deleted, **Then** it leaves Saved; restoring it brings it back with the same labels.
3. **Given** a card with one label, **When** the member takes that mark back on the card, **Then** it is gone from Saved the next time they see the list.
4. **Given** a card with two labels, **When** one is taken back, **Then** it leaves that label's filter and stays under the other and under All.
5. **Given** a card opened from Saved, **When** the member archives or deletes it there, **Then** they return to Saved with the same filter and the card is gone from the list; Undo brings it back.

### Edge Cases

- **Personal decks**: they have no Like or Useful, so their cards appear only as Favorites.
- **Deck on a custom domain that has stopped working**: the deck is not on a domain any more, so its cards open on the main domain like any other.
- **Custom domain, opened on the main domain**: if the hand-off fails, the member lands on the deck's own sign-in, as from the deck list.
- **Unrevealed reminders and proposed cards**: never listed, even if marked earlier.
- **Card edited after it was marked**: it keeps its place; the row shows the current title.
- **Marks made before this feature**: listed, with their original dates.
- **Card or access lost while the list is open**: opening the row shows the usual "not found".
- **Access lost since the list was last loaded**: the device may show the earlier list until the fresh one arrives, or while offline, as deck pages do. The fresh list never holds the card.
- **Offline**: the list shows as last loaded. If it was never loaded, the page says it needs a connection.
- **The list, or its next part, fails to load**: the page says so and offers to try again. Rows already shown stay.
- **Mixed languages**: the page is in English, like other pages outside a deck. Deck names and titles in Hebrew read correctly inside it.
- **"Saved" elsewhere**: the offline notice today says "showing saved cards", meaning cards stored on the device. With a page called Saved that is ambiguous.

## Requirements _(mandatory)_

### Functional Requirements

**The list**

- **FR-001**: A signed-in member MUST have one Saved page that lists the cards they have favorited, liked or marked useful, across all their decks and categories.
- **FR-002**: Each card MUST appear once per list, with its title, card type, deck name and all of the member's own labels on it.
- **FR-003**: All MUST be ordered by the member's latest mark on the card, newest first; a label's filter by when that label was given.
- **FR-004**: Every matching card MUST be reachable, however many there are, without loading them all at once.
- **FR-005**: A row MUST open the card, and going back MUST return to Saved with the same filter. Archiving or deleting the card there MUST also return to Saved, with Undo offered. Cards that open on another domain (FR-014) are exempt from the return.
- **FR-006**: Saved MUST be reachable from the menu of the bottom bar on every page that has the bar. The menu entry follows the language of the deck it is shown in.

**Labels**

- **FR-007**: The filters MUST be All, Favorites, Liked and Useful, in that order, with All as the default. The chosen filter MUST be part of the page's address.
- **FR-008**: The three labels MUST be fixed: no one can rename, delete, hide or add one.
- **FR-009**: The feature MUST use the marks members already have, and MUST NOT add another way of marking a card or change how Favorite, Like and Useful work.
- **FR-010**: A list with nothing in it MUST say which marks would fill it.

**Access and privacy**

- **FR-011**: Saved MUST list only published, revealed cards that the member can read at the moment the list is loaded, under the same rules as reading them in their deck.
- **FR-012**: A loaded list MUST NOT reveal cards left out for lack of access in any form, including a count. A list loaded earlier may stay on the device until the next load (FR-016).
- **FR-013**: A member's Saved list MUST be readable only by that member, and MUST NOT be part of any public page, link preview or public answer.
- **FR-014**: On the main domain, a card of a deck with an active custom domain MUST be listed and MUST open on that domain through the existing hand-off. On a custom domain, Saved MUST list only that deck's cards.

**Behaviour**

- **FR-015**: After a mark is added or taken back, or a card is archived, deleted or brought back, on this device, Saved MUST reflect it the next time it is shown with a connection.
- **FR-016**: Offline, Saved MUST show the list as last loaded.
- **FR-017**: The app's offline notices MUST NOT call cards stored on the device "saved cards".

### Key Entities

- **Mark**: a member, a card, a label (Favorite, Like or Useful) and when it was given. Exists today; Favorites and reactions already store it.
- **Saved list**: the member's marks grouped by card, limited to cards they can read now. Always worked out, never stored.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: From any page with the bottom bar, a member reaches a card they marked recently in at most three taps, without choosing a deck.
- **SC-002**: The first screen of Saved appears in under 1 second for a member with 10 decks and 1,000 marked cards.
- **SC-003**: In every access case under User Story 3, once the list is up to date, no title, deck name or count of an unreadable card appears.
- **SC-004**: Every card a member has marked and can read is listed exactly once under All, and under exactly the filters it is marked with.
- **SC-005**: The page can be used by keyboard and screen reader, and on a 360 px wide phone without sideways scrolling.

## Assumptions

- 066 is merged first. Without it, Saved would hold Favorites only.
- How marks are stored is the plan's choice. The starting point is to read what exists; merging Favorites and reactions into one store needs a reason beyond this page.
- No new personal data is stored: the account export and erasure already cover Favorites, and 066 covers reactions.
- The page makes no decision about a person or their content, so it adds no decision events; marking and unmarking keep theirs.
- Custom labels are reconsidered only when members ask for them, as a separate feature.

## Open Questions (BLOCKING)

None.
