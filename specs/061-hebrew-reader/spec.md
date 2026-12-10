# Feature Specification: Hebrew chrome, part 2 — the rest of the reader

**Feature Branch**: `061-hebrew-reader`

**Created**: 2026-12-07

**Status**: Draft

**Input**: User description: "E2b part 2 from community-go-list.md: Hebrew chrome for the rest of the reader — Hebrew labels and a lang="he" dir="rtl" frame across the member app beyond the surfaces 054 covered (Browse, card reader, search and Ask, deck settings, the editor, Settings, menus, notifications), and how a member chooses the language of the whole reader. Builds on 054-hebrew-chrome (deck language, typed per-surface Record<Language, T> copy). Stage 5 (public), before the deck is shared."

Roadmap: the first communal deck launch, stage 5 (public), item 3: [`community-go-list.md`](../../community-go-list.md) E2b part 2, closing G9 for the member app and taking in Track F's "member app in Hebrew". Builds on [`054-hebrew-chrome`](../054-hebrew-chrome/spec.md) (the deck language, per-surface copy in both languages, the Hebrew way in) and [`057-full-user-onboarding`](../057-full-user-onboarding/spec.md) (the own-deck note, already in both languages). E2a (content reads right to left, small fixes) is separate and comes first.

## Background

054 made the way in Hebrew for a Hebrew deck: the invite page, Join, sign-in and its mails, the consent question, the welcome and the public pages. Once the welcome closes, a Hebrew speaker lands in a reader whose every button, heading, notice, menu and date is English and laid out left to right. 054 called this mixed frame expected "until part 2". This is part 2.

What already exists and stays as is:

- **A deck has a language** (English or Hebrew), chosen by its owners, English by default; personal decks are always English (054, ADR-087).
- **The way in and the public pages follow the deck's language** (054). Strangers, and people arriving through an invite, have no account or no choice yet, so the deck decides for them. This feature does not change that.
- **Copy is kept per surface, once per language, with the same shape**, so a missing Hebrew string cannot ship (054). The sign-in, Join, welcome, own-deck note, mail, share-preview and public-page copy already have Hebrew.
- **Role names have one source** in both languages (054).
- **Content is not chrome.** Card titles and bodies, category and deck names, sources, and the words of an Ask answer are what people or the model wrote; E2a makes them read right to left. This feature does not translate or change content.
- **The landing page and waitlist stay English** (054 clarification 2026-11-28, "in part 1 or part 2").
- **The product name is Gobbit** in every language.

Why 054's rule cannot simply be extended: "a surface takes its language from the deck it shows" leaves no language for the screens that show no single deck (the deck list, Settings and profile, notifications, the share screen), for a card or the editor opened by its own address, for the personal deck (always English), and for notifications that arrive outside the app. A person also moves between decks of different languages (a Hebrew communal deck and an English family deck), and a reader whose buttons flip language and direction from one deck to the next reads as broken. So this feature gives each member a reader language of their own.

## Clarifications

### Session 2026-12-08

- Q: How should the signed-in app decide whether to show English or Hebrew? → A: Each person picks a reader language, kept with the person on every device and changed in Settings; it decides every signed-in screen in this feature, and the deck's language keeps deciding only the way in and the public pages (amends 054's rule for signed-in surfaces).
- Q: What reader language should a person have before they have ever picked one? → A: English, except that a person who joins a Hebrew deck through an invite gets Hebrew; people who joined before this feature keep English until they choose.
- Q: Should 061 also cover the card editor and sharing, reminder and event notifications, and the curator and owner tools, or only the reading screens? → A: Only reading: the reading screens and Settings (where the reader language is chosen). The editor and sharing, notifications, and the curator and owner tools stay English and go to a later spec.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A Hebrew-reading member reads the whole app in Hebrew (Priority: P1)

Dana joined the community deck through a Hebrew invite. After the welcome, the reader around the cards is Hebrew and right to left: the deck header and its menu, Browse and its category pages, the bottom bar, the card reader for every card type, favorites, coming up, search and Ask, the notifications list, the deck list, empty states, offline and error notices, and the words around every date ("Added", "Today", "Ended"); the dates themselves follow her phone's own language setting. She opens her own personal deck from the menu; it is in Hebrew too, because the language is hers, not the deck's.

**Why this priority**: this is the feature. A stranger who meets a Hebrew public page and a Hebrew way in, then an English app, has been invited into the wrong product; stage 5 shares the deck with exactly those strangers.

**Independent Test**: a member whose reader language is Hebrew opens each reading screen of a deck (and their personal deck), opens one card of each type, runs a search and an Ask, opens notifications and the deck list, then turns off the network and reopens the app. Every label and accessible name is Hebrew, dates follow the device's language setting, every screen is right to left and tagged Hebrew, and no English label shows except the product name and names people chose.

**Acceptance Scenarios**:

1. **Given** a member whose reader language is Hebrew, **When** they open any reading screen in any deck (deck home, Browse, a category, favorites, coming up, search, Ask, a card of any type), **Then** its labels, headings, buttons, notices, menus and accessible names are Hebrew, the screen is right to left and tagged Hebrew, and cards' own content shows as written.
2. **Given** that member, **When** they open screens that belong to no single deck (the deck list, the notifications list, Settings), **Then** these are Hebrew and right to left too.
3. **Given** that member in an English deck or their personal deck, **When** they read it, **Then** the chrome is Hebrew; the deck's language does not switch it.
4. **Given** that member, **When** a date or time shows anywhere in the app (relative or absolute, including event times in the event's time zone and reminder due dates), **Then** the date itself is formatted by the device's own language setting (the browser's locale), and the app's words around it are Hebrew.
5. **Given** that member, **When** they open the app offline or on a slow network, **Then** the first screen is already Hebrew and right to left; no English or left-to-right frame flashes first.
6. **Given** a member whose reader language is English, **When** they use the app, **Then** it reads and looks exactly as today, including inside a Hebrew deck.
7. **Given** that Hebrew member on a page that swipes between categories, **When** they swipe, **Then** the direction of "next" and "previous" follows the right-to-left layout.

---

### User Story 2 - A member chooses the reader language (Priority: P1)

Alex, an English speaker in the same communal deck, opens Settings and sees the reader language is English. Dana sees hers is Hebrew, because she joined through the Hebrew invite. Either can switch, and the app changes at once on that device and on every other device they use.

**Why this priority**: without it Story 1 cannot happen for anyone, and an English speaker in a Hebrew community deck would be stuck with Hebrew buttons.

**Independent Test**: a member switches the reader language from English to Hebrew in Settings, sees the app change at once, signs in on a second device and finds it Hebrew there, then switches back.

**Acceptance Scenarios**:

1. **Given** any signed-in member, **When** they open Settings, **Then** they see their reader language (English or Hebrew) and can change it, with each choice named in its own language.
2. **Given** a member who changes it, **When** the change is saved, **Then** the whole app on that device follows at once, without a reload or sign-out, and other devices follow the next time they load.
3. **Given** a member who changes it while offline, **When** the device reconnects, **Then** the choice is saved for the person; until then the device shows the chosen language.
4. **Given** a person who has never chosen, **Then** their reader language is the default in FR-006.
5. **Given** a member whose reader language is Hebrew, **When** they follow an invite to an English deck, **Then** the invite page and Join (054's way in) follow that deck's language as today, and once inside, the reader is in their own language.

---

### Edge Cases

- **A string has no Hebrew yet**: an automated check fails before release (FR-013); nothing shows a blank, an internal key or an English stand-in.
- **Latin names inside Hebrew chrome** (a member called "Alex", an English deck name, "Gobbit"): each keeps its own direction without reordering the sentence around it; Hebrew names inside English chrome likewise (053 FR-009).
- **Content in the other direction**: an English card in a Hebrew frame, or a Hebrew card in an English frame, keeps its own direction (E2a); the frame changes only the chrome.
- **Stored names that look like chrome**: a deck's default category and the personal deck's name were written once by the system and are content now; they are not translated.
- **An Ask answer**: its words are the model's and follow the question as today; the chrome around it (the question box, "sources", notices) is in the reader language.
- **Messages from the server**: a refusal or notice the person reads on a screen in this feature ("not allowed", "gone", a failed search or Ask, a failed Settings save) is in their reader language, whether the app or the server words it.
- **A screen not in this feature, opened from a Hebrew reader** (the editor, the share screen and "my shares", review, import, links, the activity log, deck settings): it shows in English and left to right, as today, until the later spec covers it. This mixed frame is expected; it must not break the screen or leave the Hebrew frame half applied when the person returns.
- **Signed out**: the plain sign-in screen and its mail stay English (054 FR-006), even on a device a Hebrew member used; the way in through a deck still follows the deck.
- **A new person arriving through a Hebrew invite**: the way in is Hebrew (054); the reader after the welcome continues in Hebrew with no switch to English in between (FR-006).
- **The deck's language and the reader language differ**: the deck's language still decides its invite page, invite mails and public pages; the member's own screens follow the member.
- **Screens built after this feature** inside the reading screens or Settings (for example 060's export, delete and hand-over sections of Settings): they ship with both languages from the start (FR-014).
- **Two devices, different choices before sync**: the last saved choice wins on every device.
- **Mirrored layout**: icons that point a way (back, next, swipe hints) mirror in right to left; icons that do not (search, settings, play) do not.

## Requirements *(mandatory)*

### Functional Requirements

**Languages and the frame**

- **FR-001**: Every member-app surface in FR-008 MUST be available in English (as today) and Hebrew. In Hebrew, each MUST be tagged as Hebrew and laid out right to left, with direction-bearing icons and swipe directions mirrored; in English, as today.
- **FR-002**: Every label, heading, button, placeholder, notice, error message, empty state and accessible name on those surfaces MUST come from the reader language's copy, including messages worded by the server that the person reads. Names people chose, content and the product name MUST show as they are, each in its own direction.
- **FR-003**: Dates, times and relative times on those surfaces MUST be formatted with the device's own language setting (the browser's locale), never the reader language, in the time zone used today; the app's own words around a date ("Added", "Today", "Ended") come from copy in the reader language.

**Which language the reader uses**

- **FR-004**: Every person with an account MUST have a reader language, English or Hebrew, kept with the person (the same on every device) and changeable by them in Settings at any time. Each choice MUST be named in its own language.
- **FR-005**: Every signed-in surface in FR-008 MUST use the person's reader language, whichever deck it shows and whatever that deck's language. The deck's language (054) MUST keep deciding only the way in (invite page, Join, invite mails, the sign-in reached from an invite, the consent question and the welcome on arrival) and the public pages. A visitor's browser language MUST NOT decide any surface.
- **FR-006**: A person who has never chosen MUST have English, except that a person who joins a Hebrew deck through an invite and has not chosen MUST get Hebrew from that moment, so the reader after the welcome continues in the language of the way in. People who joined before this feature keep English until they choose.
- **FR-007**: A change of reader language MUST show on the device at once, without a reload or sign-out, MUST be kept on the device while offline until saved, and the app MUST open in the person's language with no English or left-to-right frame shown first, online or offline.

**Surfaces in this feature**

- **FR-008**: The surfaces are the reading screens of the signed-in member app and Settings, not already covered by 054: the deck list and deck header with its menu; Browse, category, favorites, coming up and archived pages; the card reader for every card type; search and Ask; the notifications list; Settings (including profile, privacy, notification settings and the reader language); the bottom bar and app menus; offline, update and error notices.
- **FR-009**: The platform admin screens, the landing page, the waitlist (form, confirm page and mails), the plain sign-in screen and its mail, and the app's installed name MUST stay as they are today.
- **FR-010**: The card editor and its drafts, the share screen and "my shares", review, bulk publish and discard, import, links, the activity log, deck settings, and reminder and event notifications (push and mail) MUST stay as they are today in this feature; a later spec covers them.

**No regression**

- **FR-011**: For a person whose reader language is English, everything MUST look and read exactly as today, except one deliberate change: relative times, event times and reminder dates, which today use a fixed English locale, follow the browser's locale like the other dates (FR-003).
- **FR-012**: A person's reader language MUST NOT change any content, search results, what anyone can see, or any deck's language; a deck's language MUST NOT change any member's reader language after they joined.

**Copy quality**

- **FR-013**: Each surface's Hebrew copy MUST cover every string its English copy has; an automated check MUST fail when one is missing.
- **FR-014**: A surface added after this feature to the reading screens or Settings MUST ship with both languages; the same check MUST catch one that does not.
- **FR-015**: Changing the language MUST NOT break accessibility: the same labels for screen readers, the same keyboard order (mirrored where the layout mirrors), the same focus handling.

### Accountability

- Setting a person's reader language to Hebrew on joining a Hebrew deck (FR-006) is a decision about that person's experience made by the service, and MUST be recorded as a named decision event (by ids only), as the plan's Accountability table says (constitution VIII).
- A person changing their own reader language is their own choice; the plan decides whether it is recorded beside other own-setting changes.
- No new analytics events; screen views stay as they are, under the consent rules.

### Key Entities

- **Reader language**: a setting on a person, English or Hebrew, the same on every device; English unless chosen or set by joining a Hebrew deck through an invite; decides the language of the signed-in surfaces in this feature (and, once later specs cover them, of the rest of the app and the person's notifications).
- **Deck language** (054, unchanged): decides the way in and the public pages for that deck.
- **Copy**: for each surface, every visible and spoken string, once per language, with the same shape in every language.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A member with Hebrew as reader language can walk through every screen in FR-008 without meeting an English label other than the product name and names or content people wrote.
- **SC-002**: 100% of strings on the surfaces in this feature have Hebrew copy at release, checked automatically.
- **SC-003**: Zero visible changes for members whose reader language is English, apart from the date formats named in FR-011.
- **SC-004**: A brand-new person invited to a Hebrew deck goes from the invite link to reading cards with no English label and no change of direction at any step.
- **SC-005**: A member switches the reader language in one setting and the whole app follows within a second on that device, and on their other devices the next time they open the app.
- **SC-006**: In the stage 5 walkthrough, Hebrew-speaking testers describe the app as reading naturally, with no line in the wrong direction or order and no swipe or arrow pointing the wrong way.

## Assumptions

- **Language rule** (clarified 2026-12-08): a per-person reader language for the whole member app. This amends 054's rule (ADR-087, the "Language" ground rule in `CLAUDE.md`: "the surface takes it from the deck it shows") for signed-in surfaces only; the way in and the public pages keep it. Rejected: each deck screen following its deck's language (the frame flips language and direction from deck to deck, the personal deck and deckless screens still need a person setting, and an English speaker in a Hebrew community deck gets Hebrew buttons), and the browser's language (054 rejected it; a person's choice is explicit and follows them across devices).
- **Default** (clarified 2026-12-08): English, and Hebrew for a person who joins a Hebrew deck through an invite before choosing. Existing members who joined a Hebrew deck before this feature keep English until they choose: changing a known person's app without asking is worse than one setting to flip, and the alpha testers are few and known. Rejected: Hebrew for every member of any Hebrew deck (an English-speaking family member in a communal deck would flip), and asking every person on first open (one more prompt on top of the consent question and the welcome).
- **Scope** (clarified 2026-12-08): only reading, matching the go-list's "the rest of the reader": the reading screens and Settings, where the reader language is chosen. Deferred to a later spec: the card editor and sharing (054's exclusion), reminder and event notifications (054's exclusion), and the curator and owner tools (review, import, links, activity log, deck settings). Rejected: everything in one feature (the copy grows several times over for screens few people use) and adding contributors now (the editor alone is most of that copy).
- **Two languages only**: English and Hebrew, as in 054. The copy shape lets a third be added later without changing the surfaces.
- **Excluded**: the platform admin screens (operators only, all English speakers today), the landing page and waitlist (054 clarification), the plain sign-in screen and its mail (054 FR-006; they show before a person is known), the PWA's installed name and manifest (Track J), the custom host (Track J), and translating content.
- **Hebrew copy is reviewed by a Hebrew speaker** (a curator) before release; the spec does not fix the wording. Gendered forms follow 054's choices (plural or slash forms).
- **Slicing**: Stories 1 and 2 ship together (neither is useful alone); the plan may split the reading screens into more than one PR behind the setting.
- **Depends on** 054 and 057 (merged); E2a comes first; 054's open T063–T065 (Hebrew walkthrough, quickstart, curator review of the Hebrew copy) should close before this one's walkthrough so one review covers both.
- **E2E tier**: full, for the plan to confirm. One `@full` journey: a person joins a Hebrew deck by invite and reads, searches and opens Settings in Hebrew, then switches to English. Smoke already covers getting in and reading; the language does not change whether a person can do either.
