# Feature Specification: Suggesting on communal decks

**Feature Branch**: `063-communal-suggestions`

**Created**: 2026-12-13

**Status**: Draft

**Input**: User description: "H5 Suggesting on communal decks (community-go-list.md Track H, closes G16)"

Roadmap: after launch, first item: [`community-go-list.md`](../../community-go-list.md) H5 (closes G16), [`PLAN.md`](../../PLAN.md) Phase 16 item 1 ("Suggest a card"). Builds on [`050-model-spend-guard`](../050-model-spend-guard/spec.md) (smart share switch, H11), the share and paste paths and "Your shares" (022, D193–D198) and the review screen (Phase 8, D189–D191). Track F's "suggest a card without an invite" (G12, anonymous) and a reusable "anyone with this link can join" deck link are separate and out of scope.

## Background

A communal deck is curated: owners and maintainers publish, and the community reads. Today a reader can only read, search and favourite. They cannot share, paste or create anything on the deck (G16), so a community member who finds a good link or knows a useful fact has no way to offer it except outside Gobbit. The only role that can add is `editor`, and an editor's card from the composer is published at once and an editor can edit and archive any card, which is why curators avoid it on the communal deck (H3).

What exists and stays:

- **Proposals.** Shares, pastes, email-in, the iPhone Shortcut and imports arrive as `proposed` cards. Publishers (owners, maintainers) review them and publish or discard. A proposal is visible only to publishers and to the person who made it (D96).
- **"Your shares"** lists what a person sent to a deck with its state: processing, waiting for review (with a reason when it was held), published, not added.
- **Smart share** (H11): model extraction runs only for people with the switch; everyone else's share is saved as sent, with a notice that smart share is coming soon.
- **Daily caps** per person per channel and across channels limit how much anyone can send.
- **Roles are unchanged by this feature**: reader, editor, maintainer and owner keep what they can do today.

## Clarifications

### Session 2026-12-14

- Q: Should readers who can suggest also send suggestions through the iPhone Shortcut and email-in (send-in tokens)? → A: No. Suggesters use the form, the paste box and the Android share target; send-in tokens stay for people who can create cards.
- Q: Should the suggest action, form, confirmation and the suggester's list follow the person's reader language (Hebrew included)? → A: Yes. The whole suggester path follows the reader language (English or Hebrew, right to left); the publisher's review screens stay as they are. This narrows 061 FR-010 for the suggester's path only.
- Q: When a suggestion is published, do other members see the suggester's name on the card? → A: Yes, as on any card: members see the suggester as creator and publishers see them in review; public pages show no creator, as today; the suggest form says the name will show.
- Q: How does a reader find out their suggestion was published or not added? → A: An in-app notice in Notifications when a suggestion is published (not when it is dropped), plus their suggestions list. No push or mail, for this or any other suggestion outcome, until people ask for it.

### Session 2026-12-16

- Q: Can a reader attach photos on the suggest form opened from the deck? → A: No photo picker. Photos come in only from another app's share sheet, as the paste box works today (analyze I1).
- Q: Does the `/share` deck picker follow the reader language for a suggester? → A: No. The picker, its "Suggest to {deck}" option included, stays English; the suggest form it hands off to follows the reader language (analyze I2, D627).

### Session 2026-12-21

- Q: Can a suggestion carry PDF, audio or video files, or photos only? → A: Any file a share takes today (photos, PDF, audio, video), with the same limits; they come in only from another app's share sheet, like photos.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A reader suggests a card (Priority: P1)

Noa reads the community deck as a reader. The deck's owner has switched suggesting on. In the deck she sees "Suggest a card". She opens it, pastes a link to a clinic's opening hours, adds a line of her own and sends it. The form says plainly that her suggestion goes to the deck's curators for review and is not published until they accept it. A confirmation tells her the same. On Android she can also share a page straight from the browser to the community deck, which appears in the share picker as a deck she can suggest to.

**Why this priority**: this is the feature. The community knows things the curators don't, and this is the first way for them to offer it inside Gobbit.

**Independent Test**: on a communal deck with suggesting on, sign in as a reader, send a suggestion through "Suggest a card" and through the share target. Both arrive as proposals in the deck's review list; neither is visible to other members; the reader's card lists are unchanged.

**Acceptance Scenarios**:

1. **Given** a reader of a communal deck with suggesting on, **When** they open the deck, **Then** they see a way to suggest a card, and no way to create a published card, import or edit existing cards.
2. **Given** the suggest form, **When** the reader looks at it before sending, **Then** it names the deck and says the suggestion goes to the deck's curators for review; it never reads as saving to their own deck.
3. **Given** the suggest form, **When** the reader sends a link, text, files shared in from another app (photos, PDF, audio or video), or any mix of them, **Then** a proposal is created on that deck, and the reader sees a confirmation that it is waiting for review.
4. **Given** a reader sharing from another app on Android, **When** the share picker lists decks, **Then** communal decks where they can suggest are listed and marked as decks they suggest to, and sending there creates a proposal as in 3.
5. **Given** a reader of a communal deck with suggesting off, or of a shared deck, **When** they look for a way to add, share or suggest, **Then** there is none, as today, and sending to that deck by any route is refused.
6. **Given** a reader without the smart share switch, **When** they suggest, **Then** nothing reaches the model; the suggestion is saved as sent, with the existing smart share notice.

---

### User Story 2 - Curators review suggestions as proposals (Priority: P1)

Avi, a maintainer, opens the deck's review list. Noa's suggestion is there among the other proposals, showing who sent it. He fixes the title, files it in "Health" and publishes it. The next day he discards a suggestion that duplicates an existing card.

**Why this priority**: a suggestion is only worth something once a curator can act on it; without review the feature produces nothing. It must ship with Story 1.

**Independent Test**: as a maintainer, find a reader's suggestion in review, edit and publish it; discard another. The published card reads like any other card; the discarded one disappears from review.

**Acceptance Scenarios**:

1. **Given** a reader's suggestion, **When** a publisher opens the review list, **Then** it is listed with the other proposals and shows who sent it.
2. **Given** a suggestion, **When** a publisher edits, files and publishes it, or discards it, **Then** it behaves exactly as any proposal does today (bulk publish and bulk discard included).
3. **Given** a reader, **When** they look at any deck screen, **Then** they never publish, edit, file or archive a card, their own suggestion included.
4. **Given** a published suggestion, **When** members read it, **Then** it shows the suggester as its creator, as any card shows who added it.

---

### User Story 3 - The suggester sees what happened (Priority: P2)

Two days later Noa sees a notice in Notifications: her clinic-hours suggestion was published; tapping it opens the card. A week later she opens "Your suggestions" on the community deck. The clinic hours show "Published"; a second suggestion shows "Waiting for review"; a third shows "Not added".

**Why this priority**: people stop suggesting if their suggestions vanish. The list exists for shares already, so this is a small step, but the feature works without it.

**Independent Test**: as a reader with three suggestions in three states, open the list: each shows its state; a published one opens as a card; nothing in the list reveals another member's proposal or a card the reader cannot read.

**Acceptance Scenarios**:

1. **Given** a reader who has suggested on a deck, **When** they open their list of suggestions for it, **Then** they see each of their suggestions with its state: processing, waiting for review, published or not added.
2. **Given** a published suggestion filed in a category the reader can read, **When** they open it from the list, **Then** it opens as the card.
3. **Given** a suggestion that was published into a category the reader cannot read, or discarded, **When** they look at it in the list, **Then** they see its state and their own preview only, never the card or the category.
4. **Given** a suggestion held as a possible duplicate, **When** the reader looks at it, **Then** they see that it waits for review, never which existing card it matched.
5. **Given** a publisher publishes a reader's suggestion, **When** the reader next opens Notifications, **Then** one notice says it was published and opens the card if they can read it; no push or mail is sent.
6. **Given** a publisher discards a reader's suggestion, **When** the reader opens Notifications, **Then** there is no notice about it; the list shows "Not added".

---

### User Story 4 - The owner switches suggesting on and off (Priority: P1)

Rina owns the community deck. In deck settings she finds "Members can suggest cards", off by default, and switches it on. When too many low-value suggestions come in, she switches it off: readers lose the suggest action at once, and what is already waiting stays in review.

**Why this priority**: the setting is the safety valve that makes the feature acceptable on a deck the public may be reading. Without it, nothing else may ship.

**Independent Test**: as an owner, switch the setting on and off on a communal deck; as a maintainer, see that you cannot change it; on a shared or personal deck, see that the setting does not exist and a request to set it is refused.

**Acceptance Scenarios**:

1. **Given** a communal deck, **When** it is created or this feature ships, **Then** suggesting is off.
2. **Given** an owner (account owner or co-owner) of a communal deck, **When** they open deck settings, **Then** they can switch suggesting on or off.
3. **Given** a maintainer, editor or reader, **When** they try to change the setting by any route, **Then** they cannot.
4. **Given** a shared or personal deck, **When** anyone opens its settings or tries to set suggesting by any route, **Then** the setting does not exist and the request is refused.
5. **Given** suggesting is switched off, **When** a reader next acts on the deck, **Then** the suggest action is gone and new suggestions by any route are refused; suggestions already waiting stay in review and in the suggester's list.

---

### Edge Cases

- **Suggesting off while a reader has the form open**: sending is refused with a message that the deck no longer takes suggestions; nothing is saved.
- **Daily limit reached**: the suggestion is refused with a message saying the limit for today is reached and to try again tomorrow; nothing is saved.
- **The reader becomes an editor** (or higher): from then on they add as an editor does today; their earlier suggestions keep their state.
- **The suggester leaves or is removed** from the deck: their waiting suggestions stay in review, as any departed member's proposals do today; they no longer see the deck or their list for it.
- **The suggester closes their account** (060): their suggestions follow 060's rules for a closing member's proposals and cards.
- **The deck stops being communal or loses its last owner**: decks cannot change kind today; a deck waiting for an owner (060) keeps its setting and its review list.
- **Category the reader cannot see**: a suggestion is never filed by the suggester or by extraction into a category the suggester cannot read; a suggested new category reaches the publisher, as today, and is created only on publish.
- **Surveys**: a reader's shared poll never becomes a survey card (surveys need `survey.manage`); it is saved as an ordinary proposal, as for any sharer without that permission.
- **Files on a discarded suggestion**: photos or other files uploaded with a suggestion that is discarded are cleaned up like any unreferenced media.
- **Offline**: the suggest action is unavailable offline, as sharing is today; a pending share from the share target waits for the connection, as today.
- **On the deck's own domain** (062): suggesting works there as on the main domain; the installed app's share target stays on the main domain and suggestions sent through it are reviewed on the custom domain.
- **Public visitors**: nothing changes for anonymous readers; suggestions are never public and never in public search.
- **Right-to-left names** of the deck and the suggester render in their own direction.

## Requirements *(mandatory)*

### Functional Requirements

**The setting**

- **FR-001**: A communal deck MUST have a "members can suggest" setting, off by default, including for every communal deck that exists when this feature ships.
- **FR-002**: Only the deck's owners (the account owner and co-owners) MUST be able to change the setting. Shared and personal decks MUST NOT have it, and any attempt to set it on them MUST be refused.
- **FR-003**: Switching the setting off MUST stop new suggestions at once by every route, and MUST leave suggestions already waiting in review and in their suggesters' lists.

**Who can suggest and how**

- **FR-004**: When the setting is on, readers of that deck MUST be able to suggest cards through: a "Suggest a card" form in the deck (a link and text, plus files shared in from another app — photos, PDF, audio or video — as the existing paste box and share target take), the paste box, and the share target. Send-in tokens (iPhone Shortcut, email-in) MUST NOT be available to a suggester for that deck, and a token request or token send by a suggester MUST be refused. Editors, maintainers and owners keep their current paths unchanged.
- **FR-005**: Every suggestion MUST arrive as a proposal. No route MUST let a reader publish, edit, file, archive or delete any card, their own suggestion included.
- **FR-006**: Before sending, the suggest form and the share picker MUST make clear that the suggestion goes to the named deck's curators for review, is not published until they accept it, and once published shows the suggester's name to the deck's members.
- **FR-007**: Readers on a communal deck with the setting off, and readers on shared decks, MUST have no way to add, share or suggest, as today; requests by any route MUST be refused.
- **FR-008**: A reader's suggestion MUST reach the model only if that reader has the smart share switch (H11); otherwise it MUST be saved as sent, with the existing notice.
- **FR-009**: Suggestions MUST be limited per person per deck per day, at a level below an editor's share limits, in addition to the existing per-person caps. A refused suggestion MUST tell the person the limit is reached.
- **FR-010**: A suggestion MUST NOT be filed by its suggester or by extraction in a category the suggester cannot read, and MUST never reveal to the suggester a card or category they cannot read (duplicates included).

**Review and outcome**

- **FR-011**: Publishers MUST see suggestions in the deck's review list with who sent them, and MUST be able to edit, publish and discard them exactly as any other proposal, single and bulk.
- **FR-012**: A published suggestion MUST show its suggester as its creator to members, under the existing member-name rules (no email, location or address); public pages and public search MUST show no creator, as today.
- **FR-013**: A suggester MUST be able to see their own suggestions on a deck with their state (processing, waiting for review, published, not added), and only their own. A published suggestion they can read MUST open as the card.
- **FR-013a**: Publishing a suggestion MUST give its suggester one in-app notice in Notifications, naming the deck and the suggestion and opening the card when they can read it. It MUST NOT be sent if the suggester is no longer a member of the deck or their account is closed, MUST never be sent by push or mail, and MUST be in the suggester's reader language. Discarding a suggestion MUST give no notice.
- **FR-014**: Suggestions MUST be visible only to the deck's publishers and to their suggester until published, and MUST never be public, in search for other members, in Ask or in public search before publishing.

**Reach and language**

- **FR-015**: The suggest action, form, confirmation and the suggester's list MUST be usable by keyboard and screen reader.
- **FR-016**: The suggest action and the suggester's path (the suggest form a reader reaches from the deck or is handed to from the share target or paste box, the confirmation and the suggester's list) MUST follow the person's reader language (061), English or Hebrew with a right-to-left frame, with whole-sentence copy for both languages. The publisher's review screens, and the share screen and "Your shares" for people who can create cards, stay as they are (061 FR-010). The share screen's deck picker, including its "Suggest to {deck}" option, stays English; choosing a suggest deck hands off to the suggest form, which follows the reader language.
- **FR-017**: Nothing else about roles, invites, review, import, the iPhone Shortcut and email-in tokens, or public pages changes.

### Accountability

Under constitution VIII, the plan's Accountability table MUST cover at least:

- **Suggestion accepted or refused** at submission, with the reason when refused (setting off, not a communal deck, not a reader with suggesting, daily limit reached), ids only.
- **Suggestion published or discarded** by a publisher: the existing review decisions, distinguishable as suggestions.
- **Model skipped** for a suggester without smart share: the existing H11 decision event.
- **Publish notice** created or skipped for a suggester (skipped: no longer a member, account closed), ids only.
- **Setting changed** by an owner (on or off), with the owner's id and the deck id, as a decision event or a same-transaction audit row.
- How these are watched and alerted (for example a surge of refused-for-limit or of discards on one deck).
- No analytics events beyond what the app already sends under the consent rules.

### Key Entities

- **Suggesting setting**: a per-deck on/off flag, communal decks only, off by default, changed only by owners.
- **Suggestion**: a proposal made by a reader of a communal deck with suggesting on; reviewed like any proposal; visible to publishers and its suggester until published.
- **Suggester's list**: a reader's own suggestions on a deck with their states.
- **Suggestion limit**: how many suggestions one person may send to one deck per day.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A reader can send a suggestion in under one minute from opening the deck, and on Android in under 30 seconds from another app's share sheet.
- **SC-002**: 100% of suggestions arrive as proposals; zero are published without a publisher's action.
- **SC-003**: 100% of attempts to suggest by any route on a shared deck, a personal deck or a communal deck with suggesting off are refused, and each refusal is recorded.
- **SC-004**: Zero suggestions are seen by anyone other than the deck's publishers and the suggester before publishing, and zero private categories or cards are revealed to a suggester.
- **SC-005**: Zero model calls are made for suggesters without the smart share switch.
- **SC-006**: Switching suggesting off removes the suggest action for every reader on their next action on the deck, with zero suggestions lost from review.
- **SC-007**: In the first month after it is switched on for the community deck, readers send suggestions and curators publish at least some of them (the walkthrough confirms both sides work end to end).
- **SC-008**: Every published suggestion gives its suggester exactly one in-app notice, and zero push messages or mails are sent about any suggestion.

## Assumptions

- **Channels: the suggest form, the paste box and the share target only** (clarified 2026-12-14). The iPhone Shortcut and email-in use send-in tokens, which stay for people who can create cards; iPhone readers suggest through the form or paste box. Rejected for now: tokens for suggesters (one inbound address per reader widens the send-in surface); revisit if communities ask.
- **The suggester's path is in the reader's language** (FR-016, clarified 2026-12-14), although 061 FR-010 left the share screen and "Your shares" in English: the communal deck's readers read Hebrew, and their suggesting path is short. Editors and publishers sharing to any deck keep today's English share screen and "Your shares" until the later sharing spec. Rejected: English until that spec, and Hebrew for the suggest button only.
- **The suggester's name shows on a published suggestion** (FR-012, clarified 2026-12-14), as any card shows who added it, and publishers see it in review; visitors never see it. Rejected: names for publishers only, and naming the publisher as creator (both add a special case to every card view).
- **The outcome: an in-app notice on publish, the list for everything** (clarified 2026-12-14). A published suggestion gives its suggester one notice in Notifications; "not added" shows only in their list, so a dropped suggestion never pushes bad news at them. No push or mail for any suggestion outcome until people ask for it. Rejected: the list only (suggesters would not know their suggestion landed), and push for both outcomes.
- **No editing or withdrawing a waiting suggestion**: the suggester sends a new one or asks a curator. Today only roles that can edit cards can change a proposal; this feature keeps that.
- **The daily limit is per person per deck** and lower than an editor's share caps (for example 10 a day); its exact value and whether it is tunable are for the plan (a new env var needs the maintainer's approval, constitution VII).
- **Files are allowed** as in any share: photos, PDF, audio and video come in from another app's share sheet (the paste box has no file picker), with the existing limits and byte checks.
- **"Suggest a card" is the paste box's short form addressed to the deck**, not the card editor: the card editor's types and fields are a publisher's tool.
- **No change for editors on communal decks**: their cards still publish at once. Curators who want review for everyone keep giving readers the reader role and switch suggesting on.
- **Owners only, not maintainers, switch the setting** (go-list H5): it decides who may send content to the deck, which is a membership matter.
- **Out of scope**: anonymous suggesting (G12), a reusable join link, suggesting on shared decks, editing an existing card by suggestion, comments or threads, likes, push or mail about suggestions, a notice when a suggestion is not added, and any Hebrew for the publisher's review screens.
- **E2E tier**: full, for the plan to confirm. Suggesting is a secondary journey on one deck kind behind an off-by-default setting; the role and setting refusals are covered at the integration tier.
