# Feature Specification: Report a problem with a card

**Feature Branch**: `064-report-a-problem`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "E3b Report a problem (community-go-list.md Track E, G10; PLAN.md Phase 14 part 2). Reports about a card (wrong, outdated, broken link, inappropriate) are stored and routed to the people who curate the deck, never shown publicly; anonymous reports from public pages go behind the anonymous rate limiter. Settle Phase 14's report-flow open decisions. Like/useful and discussion threads are out of scope."

Roadmap: [`community-go-list.md`](../../community-go-list.md) E3b (G10), after launch, next to H5 ([`063-communal-suggestions`](../063-communal-suggestions/spec.md)); [`PLAN.md`](../../PLAN.md) Phase 14 item 2. Lands after [`063-communal-suggestions`](../063-communal-suggestions/spec.md) (on its own branch until merged): it reuses 063's derived notice in Notifications and touches the same review area. Builds on public decks and pages (Phase 8, D174–D191), the anonymous rate limiter (D175, ADR-056), the review screen (D107, D189–D191), Notifications (D298, D366), deck language (D490–D502, ADR-087), custom deck hosts (062, ADR-095) and account export and erasure (060, ADR-093). Decisions reserve D631 onward and ADR-097.

## Background

A card goes stale: a clinic changes its hours, a link dies, a price moves, or a card should never have been published. Today the only way to tell the curators is outside Gobbit. The app menu's "Report a problem" opens the project's public issue tracker, which is for app bugs, not content, and needs an account there. The planned stop-gap E3a (a prefilled mail or chat link on each card, an alpha item) is not built yet; this feature does not depend on it.

What exists and stays:

- **Curators.** Owners and maintainers ("publishers") review proposals and can edit, archive and publish any card. Editors can edit and archive; readers can only read, search and favourite.
- **Public reading.** A communal deck can be public: strangers read it on server-rendered pages with no script (on the product domain or the deck's own domain), limited per address by the anonymous rate limiter.
- **The review screen** shows publishers a count of what waits for them.
- **Notifications** shows a member what is waiting on them (reminders, events).
- **The app menu's "Report a problem"** keeps pointing at the issue tracker for app bugs; this feature is about cards.

Out of scope: like and useful (Phase 14 item 1), discussion threads (item 3), reporting a deck, a member or a proposal, and Track F's anonymous "suggest a card".

## Clarifications

### Session 2026-12-21 (unattended, auto-clarify)

- Q: Which decks take reports? → A: Members can report on shared and communal decks; visitors only on public communal decks (the only decks they can read); personal decks never. (assumed: a family deck goes stale too, and a personal deck's only reader is its curator)
- Q: Who can report? → A: Any member who can see the published card, in any role, and visitors with no session on public pages. (assumed)
- Q: Fixed reasons or free text? → A: A fixed reason (wrong or outdated, broken link, inappropriate, other) plus an optional plain-text note of at most 500 characters, required for "other". (assumed: fixed reasons can be counted and alerted on; the note gives curators the detail)
- Q: Who receives reports? → A: Owners and maintainers only, the people who publish and review proposals today; editors are not routed reports. (assumed)
- Q: Own inbox or the review queue? → A: A Reports section in the existing review area, with its own count; reports never enter the proposal list. The deck header's Review entry counts proposals plus cards with open reports, so one entry tells curators something waits. (assumed)
- Q: What closes a report? → A: A curator marks all open reports on a card "Fixed" or "Dismissed" at once; archiving or deleting the card closes them as "Card removed"; the reporter can withdraw their own open report. A closed report never reopens. (assumed)
- Q: Does the reporter hear back? → A: A member sees a notice in Notifications when their report closes as "Fixed", shown for 14 days and not counted on the bell, the same derived notice 063 uses for a published suggestion; no notice for "Dismissed" or "Card removed"; visitors hear nothing. (assumed, 063 D626 precedent)
- Q (FR-017): Do curators get a push or mail when a card is reported? → A: No. Only the waiting count in the app, until people ask for more; same stance as 063 for suggestion outcomes, and it saves mail headroom. (assumed)
- Q (FR-015): How long are closed reports kept? → A: 90 days after closing, then deleted; open reports stay until closed. A visitor's note is free text that may carry personal data, so it does not live forever. (assumed)
- Q: The card activity log or a store of their own? → A: Their own store. A report is about a card, not a change to it; the close is recorded on the report itself (who and when) plus a decision event. (assumed)
- Q: How are the limits made operator-tunable? → A: They are not. All report limits are named code constants in `@gobbit/shared/reports`, like the public per-address limits and the survey limits; changing one is a one-line code change and a deploy. No new env var. (maintainer decision, 2026-12-21; resolves OQ-1)
- Q: Account export and erasure? → A: A member's reports are in their export; erasure keeps the reports for the curators with the reporter removed ("Former member"), as cards are kept. (assumed, 060 precedent)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A member reports a card (Priority: P1)

Dana reads her neighbourhood's communal deck. The card for the after-hours pharmacy gives a phone number that no longer answers. On the card she chooses "Report a problem", picks "Wrong or outdated", adds "number disconnected since December" and sends. A confirmation says the deck's curators will see it and that it is not shown to anyone else. Opening the card again, she sees that she has already reported it, and can change or withdraw her report while it is open.

**Why this priority**: members are the people most likely to notice a stale card, and their reports arrive with a known sender the curators can trust.

**Independent Test**: as a reader of a shared or communal deck, report a published card. The report is stored for that deck, nobody but the deck's curators and the reporter can see it, and the card itself is unchanged.

**Acceptance Scenarios**:

1. **Given** a member of a shared or communal deck looking at a published card they can see, **When** they open the card's actions, **Then** they find "Report a problem".
2. **Given** the report form, **When** the member looks at it, **Then** it offers a fixed list of reasons (wrong or outdated, broken link, inappropriate, other), an optional short note, and says the report goes only to the deck's curators.
3. **Given** a reason (and, for "other", a note), **When** the member sends it, **Then** the report is stored, they see a confirmation, and the card is not changed or hidden.
4. **Given** a member with an open report on a card, **When** they report the same card again, **Then** they update their open report rather than adding a second one, and they can withdraw it.
5. **Given** a personal deck, **When** its owner opens a card, **Then** there is no "Report a problem".
6. **Given** a member who has reached their daily report limit, **When** they send another, **Then** it is refused with a plain message saying when they can report again.

---

### User Story 2 - Curators see and close reports (Priority: P1)

Avi maintains the deck. Where he already reviews proposals he sees that reports are waiting, with a count. The reports list groups them by card: the card's title, how many open reports it has, their reasons, notes and when they came in, and who sent each (a member's name, or "Visitor"). He fixes the pharmacy number, then marks the card's reports "Fixed". Another report says a recipe is "inappropriate"; he reads the card, disagrees and marks it "Dismissed". When a card is archived or deleted, its open reports close on their own.

**Why this priority**: a report nobody reads is worse than none. Without the inbox, User Stories 1 and 3 only collect data.

**Independent Test**: with open reports on two cards, sign in as a maintainer: both cards are listed with their reports and the count matches; mark one "Fixed" and one "Dismissed"; both leave the open list and the count drops. Editors and readers of the same deck see no reports.

**Acceptance Scenarios**:

1. **Given** open reports on a deck, **When** an owner or maintainer opens the deck's review area, **Then** they see that reports are waiting, with the number of cards that have open reports.
2. **Given** the reports list, **When** a curator opens it, **Then** each reported card appears once, with its open reports (reason, note, when, reporter as member name or "Visitor"), newest card activity first, and a way to open the card.
3. **Given** a card with open reports, **When** a curator marks them "Fixed" or "Dismissed", **Then** every open report on that card closes with that outcome, who closed it and when.
4. **Given** a card with open reports, **When** the card is archived or deleted by anyone, **Then** its open reports close as "Card removed"; restoring the card does not reopen them.
5. **Given** an editor or reader of the deck, **When** they look anywhere in the app, **Then** they see no reports other than their own.
6. **Given** a public deck page or any member's view of the card, **When** anyone other than a curator or the reporter looks, **Then** nothing shows that the card was reported, and no count is shown.

---

### User Story 3 - A visitor reports a card on a public page (Priority: P2)

A stranger finds the deck's public page for a bus timetable and sees it is from last year. Under the card there is "Report a problem". It opens a short form on a page of its own (the public pages run without script): the reasons, an optional note, and a send button. After sending, they see a thank-you page in the deck's language. The report reaches the curators as from "Visitor"; nothing about the visitor is kept.

**Why this priority**: public decks are read mostly by people with no account, and a public card that is wrong reaches the most people. It comes after members because anonymous input needs abuse limits, and the members' path already covers alpha and the cohort.

**Independent Test**: on a public communal deck, as a visitor with no session, send a report from a card page. It appears in the curators' list as from "Visitor"; repeated sends from one address are refused past the limit; the card page itself is unchanged and still served from cache.

**Acceptance Scenarios**:

1. **Given** a public communal deck, **When** a visitor views a card page (on the product domain or the deck's own domain), **Then** it links to a report form for that card in the deck's language.
2. **Given** the report form, **When** a visitor sends a reason (and, for "other", a note), **Then** the report is stored as from a visitor, and they see a thank-you page.
3. **Given** a visitor who sends more reports than the per-address limit allows, **When** they send another, **Then** it is refused with a plain "try again later" page.
4. **Given** a deck that is not public, a personal deck, or a card a visitor cannot see (private category, proposal, hidden reminder, archived or deleted), **When** a visitor requests its report form or sends a report for it, **Then** they get the same not-found answer as for the card page.
5. **Given** an automated submission (the hidden trap field filled in), **When** it arrives, **Then** the visitor sees the same thank-you page and no report is stored.

---

### User Story 4 - The reporter hears back (Priority: P3)

A week after her report, Dana sees a notice in Notifications: the pharmacy card she reported was fixed. If the curators had dismissed it, she would see no notice; opening the card would no longer show an open report.

**Why this priority**: closing the loop makes members keep reporting, but the reports themselves already deliver value without it.

**Independent Test**: a member reports a card; a curator marks it "Fixed"; the member sees a notice naming the card in Notifications. Repeat with "Dismissed": no notice.

**Acceptance Scenarios**:

1. **Given** a member's open report, **When** a curator marks the card's reports "Fixed", **Then** the member sees a notice in Notifications naming the card, with a link to it, for 14 days; it does not light the bell.
2. **Given** a member's open report, **When** it closes as "Dismissed" or "Card removed", **Then** no notice is shown.
3. **Given** a member who has lost access to the deck or the card by the time it is fixed, **When** the report closes, **Then** no notice is shown.

---

### Edge Cases

- A card is moved into a category the reporter can no longer see: their open report stays for the curators; the reporter no longer sees the card, so they cannot change or withdraw it.
- A card is edited after a report: the report stays open until a curator closes it; editing never closes reports on its own.
- A reporter leaves the deck or is removed: their reports stay for the curators, still showing their name; they get no notice later.
- A reporter's account is erased: their reports stay for the curators, shown as from "Former member"; their notes stay, as their cards do.
- A deck stops being public while visitor reports are open: those reports stay; new visitor reports are refused as not found.
- Many reports on one card in a short time (a brigade, or a genuinely broken card): every report is stored within the limits, the card is not hidden or changed, and the burst is recorded for operators.
- A visitor's note contains a link, markup or a script: it is shown to curators as plain text only and is never made clickable; control and text-direction override characters are removed when it is stored.
- The member is offline: "Report a problem" says it needs a connection; nothing is queued for later.
- Reports on reminders and events: a revealed reminder or an event card can be reported like any card; a reminder before reveal cannot be seen, so cannot be reported.
- A survey card: can be reported like any card; reporting never touches its answers or results.
- A curator reports a card in their own deck: allowed, and it lands in the same list (useful as a note to co-curators).
- Another site submits the visitor form from someone's browser: it counts as one more visitor report under the same limits and carries no account, so nothing can be done in that person's name.
- A card restored or undeleted after its reports closed as "Card removed": the old reports stay closed; anyone can report it again as new.

## Requirements *(mandatory)*

### Functional Requirements

**Who can report what**

- **FR-001**: Members of a shared or communal deck, in any role, MUST be able to report any published card they can see in that deck. Personal decks MUST have no reporting.
- **FR-002**: Visitors with no session MUST be able to report a published card on a public communal deck, only through the public pages (product domain or the deck's own domain), and only for cards those pages show.
- **FR-003**: A report MUST be refused with the same not-found answer the card itself would give when the reporter cannot see the card (not a member, private category, proposal, hidden reminder, archived, deleted, deck not public for visitors).

**The report**

- **FR-004**: A report MUST carry one reason from a fixed list: wrong or outdated, broken link, inappropriate, other. A note MUST be optional, except for "other", where it is required.
- **FR-005**: A note MUST be plain text of at most 500 characters (counted after trimming surrounding whitespace; an empty note counts as none); longer notes are refused, not cut. Notes MUST be shown to curators only as plain text, never as rendered markup or live links.
- **FR-006**: A member MUST have at most one open report per card: reporting again updates the reason and note of their open report; they MUST be able to withdraw it while it is open, which deletes it.
- **FR-007**: The report form and its confirmation MUST follow the deck's language (English or Hebrew, right to left), including the public pages.

**Where reports go**

- **FR-008**: Reports MUST be visible only to the deck's owners and maintainers, and a member's own reports to that member. They MUST never appear on public pages, in search, in Ask, in deck exports, or as a count anywhere outside the curators' view.
- **FR-009**: Owners and maintainers MUST see, where they already review the deck, that reports are waiting, with the number of cards that have open reports.
- **FR-010**: The reports list MUST show each card with open reports once, with every open report on it (reason, note, time, reporter as member name, "Former member" or "Visitor"), and a way to open the card.
- **FR-011**: A report MUST never change, hide or reorder the card it is about, whatever the number of reports.

**Closing reports**

- **FR-012**: An owner or maintainer MUST be able to close all open reports on a card at once as "Fixed" or "Dismissed"; the close MUST record who closed them and when. If another curator already closed them, the second close is told nothing is open and changes nothing.
- **FR-013**: When a card is archived or deleted, its open reports MUST close as "Card removed" at the same moment, recording the person who removed it (none when the system did); restoring or undeleting the card MUST NOT reopen them.
- **FR-014**: A closed report MUST NOT reopen. A new report on the same card starts a new open report.
- **FR-015**: Closed reports MUST be deleted 90 days after they close; open reports MUST stay until closed.

**Hearing back**

- **FR-016**: When a member's open report closes as "Fixed", the member MUST see a notice in Notifications naming the card with a link to it for 14 days, provided they can still see the card; the notice MUST NOT count on the bell. "Dismissed" and "Card removed" MUST produce no notice. Visitors hear nothing back.
- **FR-017**: Curators MUST learn of new reports through the waiting count in the app only: the deck's Review entry counts proposals plus cards with open reports. No push or mail is sent about reports.

**Limits and abuse**

- **FR-018**: Each member MUST be limited to a number of reports per day across all decks (default 20 new reports in any rolling 24 hours; changing an open report does not count); past it, reports are refused with a message saying when they can report again.
- **FR-019**: Visitor reports MUST pass the anonymous rate limiter per address (default 5 per hour) and a per-deck daily ceiling for visitor reports (default 50); past either, they are refused with a "try again later" page.
- **FR-020**: The visitor form MUST include a hidden trap field, hidden from sight, keyboard and assistive technology; a submission that fills it MUST get the normal thank-you page and store nothing.
- **FR-021**: Limits in FR-018 and FR-019 MUST be named constants in one shared module, so changing one is a single-line code change; they are not environment variables.
- **FR-022**: Nothing identifying a visitor (address, device, browser details) MUST be stored with a visitor report; records may carry only a keyed hash of the address. The visitor form and its result pages MUST never be stored by a shared cache. A visitor report never carries an account, even if the browser has a session; a signed-in member opening the public form is sent to the app, as on the card page.

**Accountability and privacy**

- **FR-023**: Every report decision MUST be recorded: accepted, updated, withdrawn, refused (with the reason: limit, not found, invalid, trap), and every close with its outcome and who closed it. Records identify people by id or keyed hash only and never contain the note.
- **FR-024**: Operators MUST be able to alert on a burst of reports on one card (default: 5 or more in one hour) and on a spike in refused visitor reports (default: more than 50 in one hour).
- **FR-025**: A member's account export MUST include the reports they made (card, deck, reason, note, state, times). Erasing an account MUST keep its reports for the curators with the reporter removed (shown as "Former member"), and remove it as the closer of any reports it closed.
- **FR-026**: When a deck is deleted, its reports MUST go with it.

### Key Entities

- **Report**: one person's report about one card. Deck, card, reporter (a member, or none for a visitor or an erased member), whether it came from a visitor, reason, optional note, state (open, fixed, dismissed, card removed), when created and last changed, and for closed reports who closed it and when. A withdrawn report is deleted, not kept.
- **Report notice**: what a member sees in Notifications when their report closed as fixed; derived from the report for 14 days after the close, not stored separately.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A member can report a card in under 30 seconds and three taps from the card.
- **SC-002**: A visitor can report a public card in under a minute, with no account and no script.
- **SC-003**: 100% of reports are visible to the deck's curators and to no one else (other members, visitors, search, Ask, public pages, exports), checked for every role and for visitors.
- **SC-004**: A curator can see every open report on a deck and close a card's reports in under a minute from opening the review area.
- **SC-005**: Repeated visitor submissions from one address past the limit are refused 100% of the time, and none of them ever changes what a card page shows.
- **SC-006**: Every accepted, refused, updated, withdrawn and closed report leaves a record an operator can count and alert on.

## Assumptions

- "Curators" are owners and maintainers (the people who can publish); editors are not routed reports, matching who reviews proposals today.
- Shared decks are included for members (a family deck can have stale cards too); visitors can report only on public communal decks, the only decks they can read.
- Reports live in their own store, not in the card activity log: a report is about a card, not a change to it. Closing a report is recorded with who and when on the report itself.
- Reports reuse the review area rather than a separate inbox: curators already look there, and one count to watch beats two. Reports are not proposals and never enter the proposal list.
- Grouping per card and closing all of a card's reports at once matches how curators act: one fix answers every report about it.
- The app menu's "Report a problem" (app bugs, issue tracker) stays as it is; card reports are a different thing and live on the card. E3a (a mail link on each card) stays its own alpha item; once this feature ships, the card's report action covers what E3a's card link was for, which the go-list records as an overlap.
- A member's reports are part of their personal data (export, erasure), and the note is treated like card content: kept for the curators after erasure, without the name.
- The public card page itself stays cacheable; the report form and thank-you pages are separate pages that are never cached.
- No new roles, permissions for editors, or deck settings: reporting is on for every shared and communal deck, and for visitors on every public deck.

## Open Questions (BLOCKING)

None. OQ-1 (env-var approval for the report limits) was resolved on 2026-12-21: the maintainer chose code constants (FR-021).
