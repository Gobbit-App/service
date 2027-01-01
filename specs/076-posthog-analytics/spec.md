# Feature Specification: PostHog analytics for both sites

**Feature Branch**: `076-posthog-analytics`

**Created**: 2027-01-01

**Status**: Draft

**Input**: User description: "PostHog Cloud (EU) replaces Umami as the product analytics for both production sites (the main app and decks on custom domains), posted directly without the PostHog script, behind the existing consent gate and sanitizer, with new feature-usage events, deck and site on every event, time per screen, updated privacy and consent text in English and Hebrew, and deletion of a person's PostHog data on account erasure. Approved env vars: POSTHOG_PROJECT_TOKEN (replaces ANALYTICS_SITE_ID), ANALYTICS_UPSTREAM (existing, new default), POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_API_KEY (worker only). Staging stays off."

## Background

Production has no usage numbers today. The app was built to report to a self-hosted Umami, but Umami only ever ran for staging. Both production sites (the main app, and a deck served on its own domain) therefore run without answers to simple questions: which screens people use, where they spend time, which features matter, and where new people drop out.

This feature sends the same kind of carefully limited usage data to **PostHog Cloud, stored in the EU**, in place of Umami. Nothing new has to run on our server.

**What exists and stays**:

- **Nothing is sent until a person presses Allow.** Members answer in the app or in Settings, visitors on the page. "No" and "not answered" send nothing.
- **Every event passes one filter** that only lets through known screens, known event names and known fields. Titles, text, search words, addresses and names can't get through it.
- **Our own records stay the truth.** Totals come from our database. Usage numbers cover only people who allowed them.

**Out of scope**: session recordings, heatmaps and automatic click capture; feature flags, experiments and in-app surveys by PostHog; PostHog's own script; a dashboard inside Gobbit; usage numbers for deck owners; a breakdown by country; recognising a visitor across visits; analytics on staging; keeping Umami as a second option; moving old Umami numbers; erasing a person's usage data on request while their account stays open; adding usage data to the personal data export.

## Clarifications

### Session 2027-01-01

- Q: Is one PostHog project used for both sites, or one each? → A: One. Every event says which site and which deck it came from, so each can be looked at alone or together. (assumed)
- Q: How is a visitor counted? → A: Per visit. A visitor has no identity beyond the visit, so someone who comes back the next day counts as a new visitor. Recognising them would need a lasting identifier, and the text promises none. (assumed)
- Q: Is a visitor's visit connected to their account when they sign in? → A: No. Signing in or out starts a new visit. (assumed)
- Q: When does a visit end? → A: After 30 minutes without activity, after 24 hours, when the browser tab closes, or when the person signs in or out. (assumed)
- Q: What counts as time on a screen? → A: Time the screen is open and visible. Hidden tabs and a locked phone don't count. One stretch is capped at 30 minutes, so a screen left open on a desk doesn't distort the numbers. (assumed)
- Q: Is a person's internet address sent, for a country breakdown? → A: No. The address and other request details are removed on our server before anything is passed on, and location lookup is switched off. There is no country breakdown. (assumed)
- Q: Which new features are counted? → A: Searching, asking a question, favoriting a card, reacting to a card and answering a survey. Each says the deck and, where there is a card, its type. Which card it was is not sent. (assumed)
- Q: Is accepting an invite counted? → A: No. A new member is asked about analytics only after accepting, so the event would miss exactly the people it is about. Our own records already say how each member joined. The screens before it (landing page, waitlist page, invite preview) are counted for visitors who allow it. (assumed)
- Q: Are search words or questions sent? → A: Never. A search says only whether it found anything, a question only how it ended. (assumed)
- Q: Is a survey answer sent? → A: No, only that a survey was answered. (assumed)
- Q: What happens to a person's usage data when they turn the setting off? → A: Nothing more is sent. What was already sent stays until it expires or the account is erased. PostHog ignores an id after its data was deleted, so deleting on "off" would make a later "on" silently useless. The privacy text says this. (assumed)
- Q: When is a person's usage data deleted? → A: When their closed account is finally erased, in the same step, before our own data goes. If PostHog can't be reached, the erasure fails, raises the existing alert and is tried again the next day. (assumed)
- Q: Is PostHog told about someone who never allowed analytics? → A: No. Nothing was sent for them, so their id is never sent, not even to delete it. (assumed)
- Q: What if analytics is switched on without the access needed for deletion? → A: The background worker refuses to start and says why, so a promise to delete can't be skipped silently. The website itself keeps running. (assumed)
- Q: What about people who pressed Allow when the tool was Umami? → A: The question only appears where analytics is on, and production never had it on, so no production answers should exist. This is checked before switching on, and any found are cleared so those people are asked again. (assumed)
- Q: What happens to a sharing or campaign link's tags on the landing page? → A: Only the source, medium and campaign tags are kept, and only when short and made of plain characters. The rest of the address is dropped. (assumed)
- Q: Is the privacy page translated to Hebrew? → A: No. The consent question and the settings screen exist in both languages and are updated in both. The privacy page is English only today, like every page that belongs to no deck, and translating it is a separate change. (assumed)
- Q: Is a browser's Do Not Track setting followed? → A: As today: the person's own answer decides, and without an answer nothing is sent. (assumed)
- Q: What if PostHog is slow, down or over the plan's limit? → A: Nobody notices. An event that can't be delivered is dropped, never stored or retried. (assumed)

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See what is used on both sites (Priority: P1)

The maintainer opens PostHog and sees, for the main app and for a deck on its own domain, how many people came, which screens they opened and which decks they used.

**Why this priority**: this is the gap. Everything else refines it.

**Independent Test**: with analytics on, press Allow as a member and as a visitor on both kinds of site, open a few screens, and see the matching events with the right site, screen and deck. Repeat with "No thanks" and see nothing.

**Acceptance Scenarios**:

1. **Given** a member who allowed analytics, **When** they open a screen in a deck, **Then** one page view is sent with the screen, the site and the deck, under the member's Gobbit id.
2. **Given** a visitor on a deck's own domain who pressed Allow, **When** they open a card, **Then** one page view is sent with the card screen's general pattern, that site and that deck, and no identity beyond this visit.
3. **Given** a person who has not answered or said no, **When** they use any screen on either site, **Then** nothing is sent.
4. **Given** any event, **When** it leaves our server for PostHog, **Then** it carries no internet address, cookie, sign-in data, referring page, or browser identification header.
5. **Given** analytics is not configured, as on staging, **When** anyone uses the site, **Then** nobody is asked and nothing is sent.
6. **Given** PostHog can't be reached, **When** a person uses the site, **Then** every screen works as usual and no error is shown.

---

### User Story 2 - A person's usage data goes when their account goes (Priority: P1)

A member closes their account. When the waiting period ends, the account is erased, and so is the usage data kept under their id at PostHog.

**Why this priority**: member data now goes to an outside company. Deleting it is a condition for switching this on.

**Independent Test**: erase a closed account that had allowed analytics, with a stand-in for PostHog. See one deletion request for that id, then the account gone. Make the stand-in fail and see the account kept, an alert and a retry.

**Acceptance Scenarios**:

1. **Given** a closed account past its waiting period whose owner once allowed analytics, **When** the erasure runs, **Then** PostHog is asked to delete the person and all their events, and only after it accepted is the account erased.
2. **Given** the same account, **When** PostHog refuses or can't be reached, **Then** the account is not erased, the failure is recorded and alerted, and the next daily run tries again.
3. **Given** a closed account whose owner never allowed analytics, **When** the erasure runs, **Then** PostHog is not contacted and the account is erased.
4. **Given** analytics is on but the access for deletion is missing, **When** the background worker starts, **Then** it stops with a message naming what is missing.
5. **Given** analytics was switched off later but the access for deletion is still set, **When** an account that once allowed analytics is erased, **Then** its usage data is still deleted.

---

### User Story 3 - See which features matter (Priority: P2)

The maintainer sees how many people search and how often a search finds nothing, and who uses Ask, favorites, reactions and surveys.

**Why this priority**: page views say where people are; these say what they get done there.

**Independent Test**: use each feature once as a member who allowed analytics, and see one event for each with the right deck and no content.

**Acceptance Scenarios**:

1. **Given** a member who allowed analytics, **When** a search returns, **Then** one event says the deck and whether anything was found, and nothing says what was searched.
2. **Given** the same member, **When** a question to Ask ends, **Then** one event says the deck and whether it was answered, had no answer, or failed.
3. **Given** the same member, **When** they favorite a card or add a reaction, **Then** one event says the deck, the card's type and, for a reaction, which one. Removing either sends nothing.
4. **Given** the same member, **When** they answer a survey, **Then** one event says the deck and nothing about the answer.
5. **Given** any of these actions fails, **When** the error is shown, **Then** no success event is sent.

---

### User Story 4 - See where people spend time (Priority: P2)

The maintainer sees how long each screen is really looked at, per site and per deck.

**Why this priority**: asked for, but useful only once the screens themselves are counted.

**Independent Test**: keep a screen open for a known time, switch tabs for a while, come back, then leave. The time reported adds up to the visible time only.

**Acceptance Scenarios**:

1. **Given** a screen visible for 40 seconds, **When** the person moves to another screen, **Then** about 40 seconds is reported for the first one, with its deck.
2. **Given** a screen visible for 20 seconds, then hidden for 10 minutes, then visible for 15 seconds, **When** the person leaves, **Then** about 35 seconds in total is reported.
3. **Given** a screen left open and visible for two hours, **When** the person leaves, **Then** at most 30 minutes is reported for it.
4. **Given** the browser closes the page, **When** it was visible until then, **Then** the time is still reported.

---

### User Story 5 - Know what is collected and by whom (Priority: P1)

A person asked to allow analytics reads, in the language of the screen, that the data goes to PostHog and stays in the EU, what is collected and what is not.

**Why this priority**: consent given to a text that is no longer true is not consent.

**Independent Test**: read the question and the settings screen in both languages and the privacy page in English, and compare each claim with what is sent.

**Acceptance Scenarios**:

1. **Given** the question about analytics in either language, **When** a person reads it, **Then** it names PostHog and the EU, and lists what is counted, including time on screens and the features used.
2. **Given** the privacy page, **When** a person reads it, **Then** PostHog is among the companies that receive data, the text says how long usage data is kept, that turning it off stops further collection, and that erasing the account deletes it.
3. **Given** any page that credits the tools used, **When** a person reads it, **Then** Umami is no longer named.

### Edge Cases

- **Old open tabs**: a tab opened before the update asks for the old tracker and gets "not found". It sends nothing and shows no error.
- **A screen opened before its deck is known**: the page view waits for the deck. If the person leaves first, it is sent without one.
- **Offline**: events that can't be sent are dropped. Time on screen offline is lost.
- **The answer changes mid-visit**: after "off", nothing more goes out, including the time of the screen they are on. After "on", counting starts from that moment.
- **Coming back to an open screen after more than 30 minutes**: counted as a new visit and a new page view of that screen.
- **Going back to a public page**: counted as opening it again, also when the browser shows the copy it kept.
- **Signing out**: what follows isn't sent under the member's id.
- **Two tabs**: each newly opened tab is its own visit. A duplicated tab continues the visit it was copied from.
- **Error pages, the sitemap and similar files**: never counted, as today.
- **Someone sends made-up events**: possible, because the project's public token is visible in any browser. They can distort numbers but not read anything. Accepted; our own records are the check.
- **Closing an account, then changing one's mind**: nothing is deleted at PostHog until the final erasure, so nothing is lost.
- **The same account's erasure fails after PostHog accepted**: the next run asks again, which is harmless.

## Requirements _(mandatory)_

### Functional Requirements

**Sending**

- **FR-001**: When analytics is configured, the system MUST send usage events for both the main site and decks on their own domains to one PostHog project in the EU.
- **FR-002**: The system MUST send nothing for a person who has not answered, or answered no. The existing rules for who is asked, where and how the answer is kept stay unchanged.
- **FR-003**: Events MUST go from the browser to the site the person is on, and from our server to PostHog. The browser MUST NOT contact PostHog, and no PostHog code is loaded.
- **FR-004**: Before passing an event on, our server MUST remove the person's internet address, cookies, sign-in data, the referring page, and headers that identify the browser. Location lookup MUST be off on every event.
- **FR-005**: The passing point MUST accept only event submissions of a limited size, and MUST NOT allow any other use of PostHog through our address. Nothing PostHog answers, except whether it worked, reaches the browser.
- **FR-006**: When analytics is not configured, nobody is asked and nothing is sent.
- **FR-007**: A failure to send MUST be silent, MUST NOT be retried and MUST NOT delay or change any screen.

**What an event says**

- **FR-008**: Every event MUST pass the existing filter, which allows only known event names, known screens and known fields. Anything else is dropped.
- **FR-009**: Every event MUST say the site. It MUST say the deck whenever the screen or action belongs to one, by id and never by name or address. Link previews never say the deck: the preview of a private card must look exactly like that of a missing one.
- **FR-010**: A member's events MUST carry their Gobbit id and no name, username or email.
- **FR-011**: A visitor's events MUST carry only an identifier for the visit. It MUST NOT survive the visit, and MUST NOT be connected to a member.
- **FR-012**: A page view MUST say the screen by its general pattern, and the device type, screen size, language and referring site's domain. The referring page's full address is never sent.
- **FR-013**: The landing page and the page after joining the waitlist MUST be counted as two fixed screens. Only the source, medium and campaign tags are kept, and only when they pass a strict length and character rule.

**Time on screen**

- **FR-014**: The system MUST report the visible time of each screen, with its deck. Each visible stretch is reported once, when the person moves on or the page is hidden, and is capped at 30 minutes.

**Features**

- **FR-015**: The five existing content events stay as they are, and keep being sent only after the action succeeded.
- **FR-016**: The system MUST add events for: a search that returned (found something or not), a question to Ask that ended (how it ended), a card favorited, a reaction added (which one), and a survey answered.
- **FR-017**: The new events MUST NOT carry search words, questions, answers, survey choices, text, titles or the card's id.

**Deletion**

- **FR-018**: When a closed account is finally erased and its owner ever allowed analytics, the system MUST first ask PostHog to delete the person and their events. The account MUST be erased only after PostHog accepted the request.
- **FR-019**: If that request fails, the erasure MUST stop, be recorded and alerted as a failed erasure is today, and be tried again on the next daily run.
- **FR-020**: The system MUST NOT contact PostHog about a person who never allowed analytics.
- **FR-021**: The background worker MUST refuse to start when analytics is on and the access needed for deletion is missing or incomplete, naming what is missing and never showing a value.
- **FR-022**: Deletion MUST keep working when sending is later switched off, as long as the access for deletion is set.
- **FR-023**: The access key for deletion MUST be available only to the background worker, and MUST NOT appear in logs, errors or anything sent to a browser.
- **FR-024**: Each erasure MUST record whether deletion at PostHog was requested or skipped, and why.

**Text**

- **FR-025**: The consent question and the settings screen MUST be updated in English and Hebrew, and the privacy page in English. All name PostHog and EU storage, and what is counted and what is not. The privacy page also says how long usage data is kept, what turning it off does, and what erasing an account does.
- **FR-026**: The privacy page MUST list PostHog among the companies that receive data, and its "last updated" date MUST change.
- **FR-027**: No text, credit, setting or document MUST claim that usage data stays on our own server or goes to Umami.

**Moving over**

- **FR-028**: Umami MUST be removed from the product, its local and test setups and the documents.
- **FR-029**: Staging MUST run with analytics off after the update.
- **FR-030**: The change log MUST say which settings to add, remove or change, and mark those that block a deploy as needing action.
- **FR-031**: Before analytics is switched on, stored "allow" answers in production MUST be checked and cleared, so nobody's old answer covers the new text.
- **FR-032**: Automated tests MUST NOT contact PostHog.

### Key Entities

- **Usage event**: one thing that happened (a screen opened, time on a screen, a feature used), with the site, the deck where there is one, the visit, and a few limited fields.
- **Visit**: a run of activity in one browser tab. It ends after 30 quiet minutes, after 24 hours, when the tab closes, or when the person signs in or out.
- **Consent answer**: exists today and doesn't change. Its history shows whether a member ever allowed analytics.
- **Deletion request**: one request to PostHog for one person, part of erasing their account.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: With analytics on, the maintainer can answer for each of the two sites, without touching our database: how many people came this week, the ten most used screens, the time spent on each, and how many people used each of the counted features.
- **SC-002**: 100% of events that reach PostHog name the site, and every event from a deck's screen names the deck, except link previews and when the person left before the deck was known.
- **SC-003**: In tests, none of the events sent for a fixed set of sensitive inputs (titles, search words, questions, email addresses, deck addresses) contains any of them.
- **SC-004**: No event is sent in any tested case without an Allow.
- **SC-005**: Every erased account that had allowed analytics has an accepted deletion request recorded before the erasure.
- **SC-006**: Reported time on a screen is within 2 seconds of the visible time in tests.
- **SC-007**: The app's first download stays within its existing size limit, and opening a screen doesn't get slower.
- **SC-008**: The English and Hebrew texts say the same things, and each claim matches what is sent.

## Assumptions

- The maintainer creates the PostHog project, in the EU, and the access key. Nobody else can.
- The free plan is enough: its monthly event allowance is far above what two small sites produce, and a limit is set so it can't be exceeded at a charge.
- On the free plan usage data is kept for one year, and is cleaned up monthly, so it can stay up to about two months longer. Deleted data can stay in PostHog's backups for a time.
- One PostHog project is enough, which is also what the free plan allows.
- "In the EU" describes where PostHog stores the data.
- The list of screens already used for analytics is complete; this feature adds only the landing page's two.
