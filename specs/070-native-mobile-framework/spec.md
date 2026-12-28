# Feature Specification: Native mobile framework

**Feature Branch**: `070-native-mobile-framework`

**Created**: 2026-12-27

**Status**: Draft

**Roadmap**: Phase 19 · Decision: [ADR-102](../../docs/adr.md) (D696–D698)

**Input**: The first version of this spec (2026-12-27), reworked into the spec-kit form. Its seven pass-bar items and its result rules are unchanged except where Clarifications says so.

## Background

Native Android and iOS apps are meant to become the main way members use Gobbit. The target framework is React Native with Expo. Decks are English or Hebrew, chosen per deck, so right-to-left support decides whether that target holds.

This feature is a spike: a throwaway app that answers one question, and a recorded answer. Members never receive it.

## Clarifications

### Session 2026-12-28

- Q: Item 4 lists tables, but the text of a card can't contain one. What is tested? / A: A table card, the separate card type members already use. Headings, lists, links, underline, sizes and colours are tested in the text of a card. (assumed)
- Q: Which way do cards and categories move? / A: As in the web app's Browse: cards up and down, categories sideways. Only the sideways movement mirrors. (assumed)
- Q: When does an item count as failed? / A: When it still misbehaves after three different fixes in shared components, or when the only fix is our own patched copy of the framework or of a library. Using another published library is allowed. A workaround on a single screen fails item 7. (assumed)
- Q: Who decides that an item passed? / A: The maintainer, who looks at both devices. Whoever builds the app fills in the evidence and a proposed outcome, never the final one. (assumed)
- Q: Do both phone languages count for every item? / A: Yes. Every screen is checked in both decks with the phone in both languages, so an item passes on a platform only if it passes in all four combinations. (assumed)
- Q: How is movement shown in a still picture? / A: By a screenshot taken in the middle of the movement or one before and one after it, with a line saying what was done. No video. (assumed)
- Q: What may a screenshot show? / A: Only the test app with its invented content. No notifications, account names or other apps, because the results are public. (assumed)
- Q: Which direction has the deck list, which belongs to no deck? / A: Always left to right with English labels, as the web app's pages outside a deck. Each deck's name still reads in its own direction. It is checked once per phone language instead of once per deck. (assumed)
- Q: Are dark mode, large text and screen readers part of the bar? / A: No. They work the same way in both directions, or are checked with the first real app version. The test app is light only. (assumed)
- Q: What happens to the test app afterwards? / A: Its branch is kept until the results are on `main`, then the maintainer may delete it. Nothing from it is copied into the real app without a new spec. (assumed)

## User Scenarios & Testing _(mandatory)_

The person in these stories is the maintainer, who tries the app the way a member of an English deck and a Hebrew deck would.

### User Story 1 - Read an English and a Hebrew deck in one app (Priority: P1)

The maintainer opens the test app, reads the English deck, goes back, opens the Hebrew deck and reads that. Each deck looks as if the app had been made for its language, whatever language the phone is set to.

**Why this priority**: The deck decides the language, not the phone. If one running app can't show both directions, nothing else matters.

**Independent Test**: Open both decks one after the other, with the phone in English and again in Hebrew, and compare each screen with the pass bar (FR-001 to FR-004).

**Acceptance Scenarios**:

1. **Given** the English deck is open, **When** the maintainer goes back and opens the Hebrew deck, **Then** layout and text run right to left without the app restarting, and going back to the English deck turns them left to right again.
2. **Given** the phone is set to Hebrew, **When** the maintainer opens the English deck, **Then** it looks the same as with the phone in English, and the same holds for the Hebrew deck on an English phone.
3. **Given** a Hebrew sentence with an English word, a phone number, a URL, punctuation and a member's name, **When** it is shown, **Then** every part reads in the right order.
4. **Given** a card with headings, lists, links, underline, sizes and colours, and a card with a table, **When** each is shown in both decks, **Then** every element is on the correct side and nothing is cut off, including the markers of a list that mixes Hebrew and English items.

---

### User Story 2 - Move around in both directions (Priority: P2)

The maintainer swipes through cards and categories, opens and closes a bottom sheet, flips a toggle and goes back. In the Hebrew deck every sideways movement and arrow is the mirror image of the English deck.

**Why this priority**: Navigation is drawn by the phone's own controls, which are the most likely to follow the phone's language instead of the deck's.

**Independent Test**: Walk the same route through both decks and check each movement against FR-006.

**Acceptance Scenarios**:

1. **Given** the Hebrew deck, **When** a screen with a back arrow is open, **Then** the arrow sits on the right and points right, and the title and header actions are mirrored.
2. **Given** the swipeable card view in the Hebrew deck, **When** the maintainer swipes to the next category, **Then** the next category comes from the left; in the English deck it comes from the right.
3. **Given** a bottom sheet with a toggle, **When** it opens over each deck, **Then** its content and the toggle follow that deck's direction.

---

### User Story 3 - Type in both directions (Priority: P2)

The maintainer types, selects and corrects text in a one-line field and in a many-line field, in Hebrew, in English and in both mixed.

**Why this priority**: Members write cards as well as read them, and a cursor that jumps makes a field unusable.

**Independent Test**: Follow the typing script in both decks and check it against FR-005.

**Acceptance Scenarios**:

1. **Given** an empty field in the Hebrew deck, **When** it is shown, **Then** the placeholder and the cursor are on the right.
2. **Given** a field with mixed Hebrew and English, **When** the maintainer moves the cursor, selects a word and types in the middle, **Then** the text changes where the cursor is shown.

---

### User Story 4 - Have a recorded answer (Priority: P1)

The maintainer reads one page that says, for each requirement and each platform, whether it passed, with screenshots, and what that means for the framework.

**Why this priority**: The answer is what the spike is for. It comes last only because it needs the other stories.

**Independent Test**: Someone who did not run the app can read the results page and name the chosen framework and the reason.

**Acceptance Scenarios**:

1. **Given** all seven items passed on both platforms, **When** the results are recorded, **Then** React Native is approved and the decision record is no longer conditional.
2. **Given** any item failed on either platform, **When** the results are recorded, **Then** the failing screens are built in Flutter and checked on the same devices before a framework is chosen.

### Edge Cases

- A deck or member name in the other language inside a sentence, at its start and at its end.
- A Hebrew paragraph in the English deck and an English paragraph in the Hebrew deck.
- A list whose items mix Hebrew and English.
- A sentence that ends with a number, a URL or a question mark.
- Opening the Hebrew deck first after a cold start, and switching between decks several times in a row.
- The first and the last category in the swipeable view, where there is nothing further to swipe to.

## Requirements _(mandatory)_

### Pass bar

All seven requirements pass on **both** Android and iOS.

- **FR-001 Per-deck direction**: Moving between the two decks MUST flip layout and text with no app restart.
- **FR-002 Phone language does not matter**: Both decks MUST look right with the phone in English and in Hebrew.
- **FR-003 Mixed text**: Hebrew with English words, numbers, phone numbers, URLs and punctuation MUST read in the right order, including member and deck names inside sentences.
- **FR-004 Rich text**: Headings, lists, tables, links, underline, sizes and colours MUST render correctly, using the same shared rich-text rules as the web app (`@gobbit/shared/rich-text`). Tables are shown as a table card, because the text of a card has no tables.
- **FR-005 Inputs**: Cursor, selection and placeholder MUST behave in single-line and multi-line fields, including mixed text.
- **FR-006 Navigation**: Back arrows, header, swiping between cards and categories, bottom sheets and toggles MUST all mirror correctly.
- **FR-007 No per-screen hacks**: Every direction fix MUST live in a shared component, none on a screen.

### The test app

- **FR-008**: The app MUST show test content in one English deck and one Hebrew deck, on these screens: deck list, card list, one card with rich text, a swipeable card view with categories, a bottom sheet, and a form with single-line and multi-line fields.
- **FR-009**: All content MUST be invented, because the repository is public.
- **FR-010**: The app MUST have no sign-in and call no API.
- **FR-011**: The app MUST live in the monorepo, so that it can use `@gobbit/shared`, and MUST NOT be merged into `main`.
- **FR-012**: The checks MUST run on a real Android phone and on the iOS Simulator on a Mac, in a development or release build and not in Expo Go. No iPhone or paid Apple developer account is needed.

### The result

- **FR-013**: The outcome MUST be recorded per item and platform, with screenshots, in `results.md` beside this file.
- **FR-014**: If every item passes on both platforms, React Native is approved.
- **FR-015**: If any item fails on either platform, the failing screens MUST be built in Flutter and checked on the same devices. If Flutter passes them, the apps are built in Flutter. If it does not, the decision is reopened.
- **FR-016**: The results page, the decision record and the roadmap MUST reach `main` without the app's code.

## Out of scope

- Sign-in links, the share extension and push. Each gets its own prototype later and does not decide the framework.
- Anything a member would install: store accounts, icons, offline reading, performance.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Each of the seven pass-bar items has a pass or fail for each of the two platforms: 14 recorded outcomes, none left open.
- **SC-002**: Every recorded outcome has at least one screenshot that a reader can check without running the app.
- **SC-003**: Every screen has been seen in both decks with the phone in both languages, on both platforms. The deck list, which belongs to no deck, has been seen with the phone in both languages.
- **SC-004**: One framework is named as the result, or the decision is recorded as reopened.
- **SC-005**: Nothing the spike added reaches members: the deployed app and its code are the same before and after.

## After the decision

No public iOS release until the app has run on a real iPhone: sharing from other apps, push delivery, sign-in links and performance are not proven by a simulator.

## Assumptions

- The maintainer reads Hebrew and English and gives the final pass or fail.
- The target platforms are the current Android and iOS versions; support for older ones is decided with the first real app version.
