# Feature Specification: Survey cards

**Feature Branch**: `056-survey-cards`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "a new item type for shared decks - survey item. an item with a question text (optional cover image like other types) + optional description free text. with two or more (up to 10 answers max) and optionally multiple answers not just one (default is just one) and optional "other" that allows deck users to insert short answer (up to 200 chars). survey has time to answer date+time deadline - by default must be filled - creator can toggle on the no-deadline option, disabling the deadline fields. editor level cannot create a survey - only a maintainer or admin/owner can. the type is showing for all users capable of creating new items but only clickable to those with enough privilege. for editor-level - a tooltip shows on hover/tap to explain they dont have enough rights to create it. any deck user can answer a survey that appears in a deck they can view. user can only answer once. at deck level - admin can decide whether surveys can show to anonymous users (for communal decks only) - default is false. if allowed, on the survey item level, user can decide whether this particular survey will show or not for anonymous (default is false). creator can decide whether results of survey are open or closed - if open they show constantly, if closed, only creator & admins can view results until deciding to show or when survey time elapses. for no deadline surveys, the "show results" is on without option to disable"

Builds on the card editor and composer ([`007-card-editor`](../007-card-editor/spec.md), [`039-editor-experience`](../039-editor-experience/spec.md)), card covers ([`044-card-avatar`](../044-card-avatar/spec.md)), rich-text bodies ([`038-rich-text-body`](../038-rich-text-body/spec.md)), deck admin ([`019-deck-admin`](../019-deck-admin/spec.md)), public pages and public search ([`017-public-pages`](../017-public-pages/spec.md), [`018-public-search`](../018-public-search/spec.md)), the activity log ([`020-item-events`](../020-item-events/spec.md)) and the card type siblings that came before it ([`042-events`](../042-events/spec.md)).

**Terms used here**: *deck admins* are the deck's owners (co-owners and the account owner) and maintainers, the same group the app already calls "Admins" for private categories. *Members* are everyone with a role in the deck: owners, maintainers, editors and readers. *Visitors* are anonymous people reading a public deck.

## Clarifications

### Session 2026-11-30

- Q: Who sees who answered what? → A: Answers are anonymous by default; the survey's author can turn that off. A survey that isn't anonymous says so boldly on the card before anyone answers, and members without a username can't answer it.
- Q: Are the remaining defaults right (visitors view only, ingestion limited to sharers who could create a survey, results closed by default, "admins" = owners and maintainers)? → A: Yes, all confirmed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ask the deck a question (Priority: P1)

A maintainer of a shared family deck wants to know which weekend suits everyone for a visit. They add a Survey card: the question "Which weekend works for the visit?", an optional description, an optional cover image, and three answers. They leave it as single choice, set a deadline of next Friday at 18:00 and save. The card appears in the deck like any other card.

**Why this priority**: Without creating a survey there is nothing to answer; this is the core of the feature.

**Independent Test**: As a maintainer, create a survey with 3 answers and a deadline; it is saved and shown in the deck with its question, answers and deadline.

**Acceptance Scenarios**:

1. **Given** a maintainer in a shared deck, **When** they pick Survey, enter a question, two answers and a future deadline and save, **Then** the survey card appears in the deck showing the question, the answers and when it closes.
2. **Given** the survey editor, **When** the author tries to save with fewer than 2 answers, more than 10, an empty or duplicate answer, or no question, **Then** saving is refused with a message naming what to fix.
3. **Given** the survey editor, **When** the author leaves the deadline empty without turning on "No deadline", or picks a moment in the past, **Then** saving is refused and the deadline field explains why.
4. **Given** the survey editor, **When** the author turns on "No deadline", **Then** the deadline fields are disabled and cleared, and the results setting shows as "Open" and cannot be changed.
5. **Given** the survey editor, **When** the author turns on "Allow more than one answer" and "Allow Other", **Then** the saved survey lets respondents pick several answers and add their own short answer.
6. **Given** a personal deck, **When** its owner opens the type picker, **Then** Survey is not offered.

---

### User Story 2 - Answer a survey (Priority: P1)

A reader in the same deck opens the survey, picks one answer and submits. The card now shows the answer they gave, and they cannot answer again. A cousin, who prefers another date, picks "Other" and types "The weekend after, if possible".

**Why this priority**: Answers are why a survey exists. Creating (Story 1) and answering together are the smallest useful slice.

**Independent Test**: As a reader, answer an open survey once; the card shows the reader's answer and no longer accepts another one.

**Acceptance Scenarios**:

1. **Given** a published, open single-choice survey, **When** any member who can read it (a reader included) picks one answer and submits, **Then** the answer is recorded and the card shows "You answered: …".
2. **Given** a member who already answered, **When** they open the survey on any device, or try to submit again, **Then** they see their own answer and no way to answer again; a second submission is refused.
3. **Given** a multiple-choice survey, **When** a member submits with no answer picked, **Then** it is refused; **When** they pick two answers, **Then** both are recorded as one response.
4. **Given** a survey with "Other" allowed, **When** a member picks Other, **Then** they must type 1–200 characters; an empty or longer text is refused with a message.
5. **Given** a survey whose deadline has passed, **When** a member opens it, **Then** it shows as closed and offers no way to answer; a late submission is refused.
6. **Given** a proposed, archived or deleted survey, **When** anyone tries to answer it, **Then** it is refused.
7. **Given** a member who is offline, **When** they try to answer, **Then** they are told answering needs a connection and nothing is lost from what they picked on screen.

---

### User Story 3 - See the results when the creator allows it (Priority: P1)

The maintainer created the survey with results **closed**, so members don't follow the crowd. Until the deadline only the creator and the deck admins see the counts. When the deadline passes the results open to everyone who can read the card. On another survey the creator chose **open** results, and everyone sees the counts as they grow.

**Why this priority**: Results are the outcome of the survey; who sees them, and when, is part of the request.

**Independent Test**: Create a closed-results survey, answer it as two members, and check that a reader sees no counts while the creator and a maintainer do; after the deadline (or after the creator reveals them) the reader sees them too.

**Acceptance Scenarios**:

1. **Given** a survey with open results, **When** any member who can read it opens it, **Then** they see each answer's count and share of responses and the total number of respondents, whether or not they have answered.
2. **Given** a survey with closed results before its deadline, **When** a member who is neither its creator nor a deck admin opens it, **Then** they see no per-answer counts, percentages or Other texts, only a note that results show when the survey closes and the total number of people who answered.
3. **Given** the same survey, **When** its creator or a deck admin opens it, **Then** they see the full results.
4. **Given** a closed-results survey, **When** its creator or a deck admin chooses "Show results now", **Then** everyone who can read the card sees the results from then on; this cannot be undone.
5. **Given** a closed-results survey, **When** its deadline passes, **Then** the results are shown to everyone who can read it, without anyone acting.
6. **Given** a no-deadline survey, **Then** its results are always open.
7. **Given** an anonymous survey with Other answers and results visible to a member, **Then** the member sees the Other count and the list of Other texts, with no name or other sign of who wrote each one.

---

### User Story 3a - Ask a question with names on the answers (Priority: P2)

For a sign-up ("Who brings what to the picnic?") the maintainer needs to know who answered what. In the survey editor they turn off "Anonymous answers". The card then says, in bold before the answer form, that answers show the member's username. A member who has no username yet is asked to set one in their profile before answering.

**Why this priority**: Anonymous surveys (the default) cover most uses; named answers open sign-up style surveys on top of the core.

**Independent Test**: Create a survey with anonymous answers off; the card shows the bold notice; a member with a username answers and their username appears next to their answer in the results; a member without a username cannot answer and is told why.

**Acceptance Scenarios**:

1. **Given** the survey editor, **Then** "Anonymous answers" is on by default and the author can turn it off.
2. **Given** a survey with anonymous answers off, **When** anyone who can read it opens it, **Then** a bold notice above the answers says that answers show the member's username, before they answer and after.
3. **Given** a survey with anonymous answers off and results visible to a member, **Then** the results list, for each answer and for each Other text, the usernames of the members who gave them.
4. **Given** a member with no username, **When** they open a survey with anonymous answers off, **Then** the answer form is disabled with a message asking them to set a username in their profile, and a link to do so; a response sent anyway is refused.
5. **Given** a survey that already has a response, **When** an author tries to change Anonymous answers either way, **Then** it is refused; respondents answered under the setting they saw.

---

### User Story 4 - Editors see Survey but can't use it (Priority: P2)

An editor opens the type picker to add a card. Survey is in the list but greyed out. Hovering, tapping or focusing it explains: "Only deck admins (owners and maintainers) can create surveys."

**Why this priority**: The request asks for the type to be discoverable but explained, so editors know surveys exist and whom to ask.

**Independent Test**: As an editor, open the type picker; Survey is shown, disabled, and its explanation appears on hover, tap and keyboard focus; as a maintainer it is enabled.

**Acceptance Scenarios**:

1. **Given** an editor in a shared or communal deck, **When** they open the type picker, **Then** Survey is listed but cannot be chosen, and hovering, tapping or focusing it shows the explanation.
2. **Given** a screen reader user who is an editor, **When** they reach Survey in the picker, **Then** it is announced as unavailable together with the explanation.
3. **Given** an editor, **When** they try to create a survey or edit an existing one by any route (the app, the API, a share), **Then** it is refused by the server, not only hidden in the app.
4. **Given** a reader, **Then** they see no type picker at all, as today.

---

### User Story 5 - Show a survey to visitors of a public communal deck (Priority: P3)

A neighbourhood runs a public communal deck. An owner turns on "Surveys can be shown to visitors" in the deck settings. A maintainer then creates a survey about the next clean-up day and turns on "Show to visitors" on that survey. Visitors to the public deck see the question, the answers and, once results are visible, the counts. They cannot answer; the page tells them to join the deck to take part.

**Why this priority**: Useful for communal decks but optional; the core (Stories 1–3) works without it.

**Independent Test**: On a public communal deck with the deck setting on, a survey with "Show to visitors" on appears on its public page without an answer form; a survey without it, or on a deck with the setting off, does not appear at all.

**Acceptance Scenarios**:

1. **Given** a communal deck, **When** an owner opens deck settings, **Then** they find "Surveys can be shown to visitors", off by default; shared and personal decks don't offer it.
2. **Given** the deck setting is off, **When** a survey author edits a survey, **Then** "Show to visitors" is not offered.
3. **Given** the deck setting is on, **When** an author creates a survey, **Then** "Show to visitors" is offered, off by default.
4. **Given** a public communal deck with the setting on and a survey shown to visitors, in a category visitors can read, **When** a visitor opens the public pages or searches them, **Then** the survey appears with its question, description, cover, answers and whether it is open or closed, and with results only if they are visible to every member; Other texts are never shown, only the Other count.
5. **Given** any survey not shown to visitors (setting off, survey flag off, deck not public, deck not communal, category not public), **Then** visitors don't see it anywhere: not on public pages, in public search, in the public read API or in the sitemap.
6. **Given** a visitor, **Then** there is no way to answer, and an answer attempt without a session is refused.
7. **Given** an owner turns the deck setting off, **Then** every survey disappears from public view at once; each survey keeps its own flag, so turning the setting back on shows the same surveys again.

---

### User Story 6 - Share a poll and get a survey proposal (Priority: P3)

A maintainer shares a message from a group chat that asks "Which day for the clean-up? Saturday / Sunday" into the communal deck. The share becomes a proposed survey with that question and those two answers, waiting in review for a deadline to be set.

**Why this priority**: Every new card type includes ingestion (project rule), but sharing a poll is rarer than writing one.

**Independent Test**: Share text that holds a clear question and 2–10 listed answers as a maintainer; a proposed survey appears in review with them. The same share by an editor becomes a text card.

**Acceptance Scenarios**:

1. **Given** a maintainer or owner of a shared or communal deck, **When** they share text or a page that clearly holds one question with 2–10 listed answers, **Then** a proposed survey is created with that question and those answers, in the source's wording.
2. **Given** the shared content states a valid future deadline, **Then** the proposal carries it; otherwise the proposal has no deadline and No deadline is off, and publishing it is refused until a reviewer picks a deadline or No deadline.
3. **Given** a sharer who could not create a survey in that deck (an editor, or any share into a personal deck), **Then** the share becomes the card it would be today (text or link), never a survey.
4. **Given** a proposed survey, **Then** it is never published automatically; a deck admin publishes it from review like any proposal.
5. **Given** a share that matches an existing survey in the deck with the same question and the same answers, **Then** it is flagged as a possible duplicate; shares of other types are never flagged as duplicates of a survey.

---

### Edge Cases

- **Editing after the first answer**: once anyone has answered, the question, the answers, single or multiple choice and Allow Other are locked; the description, cover and categories can still change. The deadline can only move later while the survey is open, and No deadline can no longer be switched either way.
- **Results setting after answers**: closed results can be switched to open (a reveal); open results can never be switched back to closed.
- **Deadline reached during answering**: a member who opened the survey before the deadline and submits after it is refused with "This survey has closed"; their selection is not recorded.
- **Two submissions at once** (double tap, two devices): exactly one response is recorded; the other is refused as already answered.
- **Changing an answer**: not possible; one response per member per survey is final.
- **Member leaves or is removed**: their response stays in the counts and Other list. On an anonymous survey it stays unattributed; on a named survey it is shown under the same placeholder the app uses for a removed member's cards. If they rejoin, they still cannot answer again.
- **Username changes**: on a named survey, results show each respondent's current username; a member who clears their username afterwards still has their response counted and shown under the generic member name.
- **Category visibility**: a member who can't read the survey's category can't see or answer it; a private-category survey is answered only by deck admins.
- **Archive and restore**: an archived survey takes no answers and keeps its responses; restoring it brings it back as it was (a deadline that passed meanwhile leaves it closed).
- **Delete, undelete, prune**: a deleted survey keeps its responses for the 30-day undelete window and returns with them; when the card is pruned its responses are removed with it.
- **Creator no longer an admin**: if the creator leaves or is moved to editor or reader, deck admins still manage the survey; the creator keeps only what their current role allows (answering, and seeing results when they are visible to members).
- **Time zones**: the deadline is a single moment, shown in each viewer's own time zone; the editor takes it in the author's time zone.
- **Very long deadlines**: a deadline more than 1 year ahead is refused (a fixed limit).
- **Deck changes**: a deck that stops being public, or a category that stops being public, removes its surveys from visitors at once like any card.
- **Text direction**: Hebrew questions, answers and Other texts display right to left like other card content.
- **Other text content**: Other texts are plain text; links and formatting in them are shown as typed and never rendered.

## Requirements *(mandatory)*

### Functional Requirements

**Survey card**

- **FR-001**: The system MUST support a new card type, Survey, in shared and communal decks only. Its content is a **question** (the card title, required, same limit as titles), an optional **description** (same rich-text body and limits as a text note), an optional **cover** (as on other card types), and 2–10 **answers**.
- **FR-002**: Each answer MUST be 1–100 characters after trimming, and answers in one survey MUST be unique ignoring case.
- **FR-003**: A survey MUST have a **choice mode**, single (default) or multiple, and an **Allow Other** setting (off by default). When on, respondents may add their own text of 1–200 characters.
- **FR-004**: A published survey MUST have either a **deadline** (date and time, required by default, in the future and no more than 1 year ahead whenever it is set or changed) or **No deadline** turned on, never both. Turning No deadline on disables and clears the deadline fields. Only a proposed survey may have neither (FR-029).
- **FR-005**: A survey MUST have a **results** setting, open or closed (closed by default). A no-deadline survey's results MUST be open, and the setting MUST not be changeable.
- **FR-005a**: A survey MUST have an **Anonymous answers** setting, on by default, that its author can turn off.
- **FR-006**: All rules in FR-001 to FR-005 and the edit locks in FR-016 MUST be enforced by the server for every way a survey is created or changed, not only in the editor.
- **FR-007**: Changing an existing card's type to or from Survey is out of scope.

**Who can create and edit**

- **FR-008**: Only deck owners (co-owners and the account owner) and maintainers MUST be able to create, edit, archive, restore and delete surveys. Editors MUST be refused on every route (app, API, share) even though they can create other cards.
- **FR-009**: The type picker MUST show Survey to every member who can create cards in a shared or communal deck. For editors it MUST be shown disabled, with an explanation that only deck admins (owners and maintainers) can create surveys, reachable by hover, tap and keyboard focus and announced to screen readers. Personal decks MUST not list Survey.

**Answering**

- **FR-010**: Every member who can read a survey's deck and category, readers included, MUST be able to answer it while it is published and open (before its deadline, or always for no-deadline surveys).
- **FR-011**: Each member MUST be able to answer each survey exactly once; the response is final. The server MUST reject a second response, including two sent at the same time.
- **FR-012**: A single-choice response MUST be exactly one answer or Other; a multiple-choice response MUST be one or more answers, optionally with Other. Other MUST carry 1–200 characters of plain text and is allowed only when the survey allows it.
- **FR-013**: Responses to proposed, archived or deleted surveys, to closed surveys and from people who can't read the survey MUST be refused. People who can't see the deck MUST get the same not-found answer as for any hidden card.
- **FR-014**: A member who answered MUST see their own response on the card, on every device.
- **FR-015**: Answering MUST require a connection; an offline attempt MUST tell the member so and keep their on-screen choice until they retry or leave.

**Editing after answers**

- **FR-016**: Once a survey has at least one response, its question, answers, choice mode and Allow Other and Anonymous answers MUST be locked; the description, cover and categories stay editable; the deadline may only move later and only while the survey is open; No deadline MUST not be switched; results may move from closed to open but never back.

**Results**

- **FR-017**: Results MUST show, per answer, the number of respondents who picked it and their share of all respondents, the Other count, the total number of respondents, and the list of Other texts.
- **FR-018**: Results MUST be visible to everyone who can read the survey when results are open, when the creator or a deck admin has revealed them, or once the deadline has passed. Otherwise only deck admins (the creator included while they remain one) MUST see them; others see a note saying when results will show.
- **FR-019**: The creator and deck admins MUST be able to reveal closed results early ("Show results now"); a reveal is permanent. A creator who is no longer a deck admin keeps only the rights of their current role.
- **FR-020**: On an anonymous survey, no one, the creator and deck admins included, MUST be able to see which member gave which response or wrote which Other text. Only each member's own response is shown back to them.
- **FR-020a**: On a survey with anonymous answers off, the card MUST show a bold notice, above the answers and before anyone answers, that answers show the member's username. Whoever can see the results (FR-018) MUST also see, for each answer and each Other text, the usernames of the members who gave them.
- **FR-020b**: A member with no username MUST NOT be able to answer a survey with anonymous answers off: the answer form is disabled with a message and a link to set a username in their profile, and the server refuses such a response. Names on answers MUST be usernames only, never email addresses or profile names.
- **FR-021**: Results (per-answer counts, shares, the Other count and Other texts) MUST never be served to anyone, member or visitor, before they are visible to them (not in list views, search results, share previews or any other answer). The total number of respondents is not a result: every member who can read the card sees it always; visitors see it only with results.

**Visitors (public communal decks)**

- **FR-022**: Communal decks MUST have a deck setting, "Surveys can be shown to visitors", off by default, changeable only by deck owners. Shared decks MUST not offer it, so a public shared deck never shows surveys to visitors.
- **FR-023**: When the deck setting is on, each survey MUST have a "Show to visitors" setting, off by default, changeable by whoever can edit the survey. When the deck setting is off the survey setting MUST not be offered and MUST have no effect, while keeping its value.
- **FR-024**: A survey MUST be visible to visitors only when the deck is public and communal, the deck setting is on, the survey's setting is on and it would otherwise be public like any card (published, in a public category). Otherwise it MUST be absent from public pages, public search, the public read API and the sitemap, with no placeholder.
- **FR-025**: Visitors MUST see the question, description, cover, answers and whether the survey is open (with its deadline) or closed; they MUST see results only when results are visible to every member (FR-018), and then only the counts, shares, Other count and total, never Other texts or usernames. Visitors MUST never be able to answer; the public page invites them to join the deck to take part.

**Search, Ask and other surfaces**

- **FR-026**: Members MUST be able to find surveys by question, description and answers, like other cards; visitors through public search only for surveys visible to them.
- **FR-027**: Responses and Other texts MUST never appear in search, Ask, model inputs, share previews, the activity log, notifications or exports of card content.

**Ingestion**

- **FR-028**: Ingestion MUST propose a Survey only when the sharer could create one in the target deck (FR-001, FR-008) and the shared content clearly holds one question with 2–10 listed answers, using the source's question and answers. It MUST NOT invent a question, an answer or a deadline that isn't in the source. Any other share stays the card type it is today.
- **FR-029**: A proposed survey MUST take a deadline only when the source states one that meets FR-004; a stated deadline in the past or too far ahead is dropped. Without one the proposal has no deadline and No deadline off, and publishing it MUST be refused until a reviewer chooses a deadline or No deadline. Other settings take their defaults. A proposal that fails FR-001 to FR-003 MUST fall back to a text card.
- **FR-030**: A proposed survey MUST never auto-publish, and the reason MUST be recorded.
- **FR-031**: Duplicate detection for a shared survey MUST compare only with surveys in the deck: the same question and the same set of answers (ignoring case and order) is a possible duplicate.
- **FR-032**: Bulk import of surveys is out of scope; the importer keeps its current card types.

**Records and limits**

- **FR-033**: Creating, editing (field names only), revealing results, changing either visitor setting, archiving, restoring and deleting a survey MUST appear in the deck's activity log like other card changes. Individual responses MUST NOT.
- **FR-034**: Every decision the feature makes MUST leave a named record identifying people by id only: response accepted; response refused and why (closed, already answered, not published, no access, no username on a named survey, invalid); creation or edit refused for role or lock; publishing refused for a missing deadline; results revealed early by a person (results opening at the deadline is a rule, not a decision, and needs no record); visitor settings changed; and every ingestion decision about a survey (proposed as a survey, fell back and why, held in review).
- **FR-035**: Limits that shape the experience MUST be fixed code constants in `@gobbit/shared/survey-constants`, not env vars: most answers (10), answer length (100), Other length (200) and furthest deadline (1 year).

### Key Entities

- **Survey card**: a card of type Survey. Holds the question (title), optional description and cover, its answers in order, choice mode, Allow Other, deadline or No deadline, results setting (open or closed, and when it was revealed) and Show to visitors. Lives in one deck and its categories like any card.
- **Survey response**: one member's single, final answer to one survey: the answers picked, the optional Other text and when it was given. On an anonymous survey it is tied to the member only so that "once per member" and "show me my answer" work, and never shown with the member's identity to anyone else; on a named survey it is shown with the member's username to whoever can see the results.
- **Deck visitor-survey setting**: a per-deck yes/no on communal decks, set by owners, that allows surveys to be shown to visitors.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A deck admin can create a survey with 3 answers and a deadline in under 1 minute on a phone.
- **SC-002**: A member can answer a survey in 2 taps (pick, submit) for single choice, and sees their answer confirmed immediately after.
- **SC-003**: In testing, 100% of second answers from the same member, answers after the deadline and creation attempts by editors are refused by the server.
- **SC-004**: In testing, no member who isn't the creator or a deck admin, and no visitor, receives any per-answer count, share or Other text of a closed-results survey before its deadline or reveal, on any surface.
- **SC-005**: In testing, no response to an anonymous survey is ever shown with the identity of the member who gave it, except to that member; every named survey shows its notice to 100% of members before they answer, and 0 members without a username can answer one.
- **SC-006**: In testing, a survey not allowed for visitors appears on 0 public pages, public search results or sitemap entries.
- **SC-007**: Every editor who opens the type picker can learn why Survey is unavailable without leaving the picker, by mouse, touch, keyboard or screen reader.

## Assumptions

- **Deck kinds**: "shared decks" in the request means decks with more than one member, so surveys are offered in shared and communal decks, never in personal decks.
- **Admins**: "maintainer or admin/owner" for creating means owners (co-owners and the account owner) and maintainers. "Creator & admins" for closed results means the creator plus the same group, which the app already labels "Admins". The deck-level visitor setting is owner-only, like the deck's public setting.
- **Editing**: editors cannot edit existing surveys either, since the request limits surveys to deck admins.
- **Readers answer**: "any deck user can answer" includes readers; answering is the only write a reader gets.
- **Anonymous by default**: nobody, the creator included, sees who answered what unless the author turned Anonymous answers off (confirmed in Clarifications). On a named survey, names are usernames, since the username is what members chose to show others.
- **Visitors only view**: anonymous visitors can see allowed surveys but never answer, because "answer once" can't be enforced for people without an account.
- **Visitors and Other texts**: visitors never see Other texts, only their count, since they are member-written text not chosen for publication.
- **Results default**: results are closed by default (the more private choice); the request didn't name a default.
- **Final answers**: "can only answer once" means a response can't be changed or withdrawn.
- **Open results before answering**: open results are shown to everyone who can read the survey, before or after they answer, as the request says they "show constantly".
- **Ingestion**: the project rule that every new card type includes ingestion applies; it is limited to sharers who could create a survey themselves so it never bypasses FR-008.
- **Limits**: answer text up to 100 characters and a deadline at most 1 year ahead are defaults chosen here; they fit within the existing card payload limit.
- **Requires**: the existing card editor and composer, card covers, deck settings, public pages and search, the activity log and the ingestion pipeline.

## Out of Scope

- Notifications about surveys (new survey, deadline approaching, results ready).
- Changing or withdrawing a response.
- Visitors answering surveys.
- A list of members who haven't answered yet.
- Closing a survey early once it has answers (its deadline can then only move later).
- Exporting results, charts beyond counts and shares, ranking or weighted answers, images in answers.
- Moderating or deleting individual Other texts.
- Bulk import of surveys.
- Converting existing cards to or from surveys.
