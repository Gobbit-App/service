# Feature Specification: Self-serve export and delete

**Feature Branch**: `060-export-and-delete`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "E7b — Self-serve export and delete (community go-list Track E, PLAN.md Phase 11 item 4 "Privacy basics (GDPR)": export a test user, delete it, confirm the cards remain with author "deleted user" and sign-in no longer works). A signed-in person can download everything Gobbit holds about them and can delete their own account without contacting anyone. Needed before the communal deck goes public."

Roadmap: the first communal deck launch, stage 5 (public), item 2: [`community-go-list.md`](../../community-go-list.md) E7b, [`PLAN.md`](../../PLAN.md) Phase 11 item 4. Follows E7a (privacy notice and requests by contact, handled by hand), which stays the path for correction and anything this feature does not cover. Builds on [`046-user-profile`](../046-user-profile/spec.md) (profile fields, username hold), [`051-member-email-privacy`](../051-member-email-privacy/spec.md) (no addresses in member data, the "Member" placeholder) and [`055-one-registration-flow`](../055-one-registration-flow/spec.md) (registration doors). Sign-in identities from [`058-google-sign-in`](../058-google-sign-in/spec.md) are in scope once 058 has merged.

## Background

What exists today:

- **Settings** has Appearance, Notifications, Privacy (analytics consent), Send-in (ingest tokens) and the profile. There is no export and no way to close an account.
- **A person is one user on one account.** Decks belong to the account. Co-owners hold an owner membership; only the owning account can delete a deck (D50). Nothing transfers a deck to another account.
- **A user row can be marked deleted**, and every member read already skips such users, but nothing sets the mark, and a marked row would still hold the address, names, username, location and avatar.
- **Cards outlive their creator.** A card whose creator is gone shows the same placeholder as a removed member ("Member", no avatar), and personal decks show no creator at all.
- **Records about a person** sit with the user (profile, settings, consent history, memberships, favorites, sessions, push subscriptions, send-in tokens, event mutes, notification deliveries), point at the user and survive it (cards created, activity log entries, shares and their review, search queries, model calls, survey answers, uploads, invites and invite links sent, waitlist entry) or carry only the address (pending invites to it, sign-in links, the waitlist entry).
- **Outside the database**: uploaded images (avatar, personal-deck images) at the image host, the member id in self-hosted analytics, structured logs (ids and keyed hashes only, ADR-060), and backups.

Requests by contact (E7a) cover alpha and the cohort by hand. Before the deck is public, anyone must be able to do both alone.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Download my data (Priority: P1)

Noa opens Settings, finds "Your data", and taps "Download my data". A file downloads straight away. It holds her profile and settings, the decks she belongs to and her role in each, every card she created (her personal deck in full, with its categories and sources), her favorites, reminders, survey answers, the shares she sent, the invites she sent, her search history and the sign-in devices on her account. It holds no other member's address or profile, and no secret that could sign in as her.

**Why this priority**: the right to a copy is the simpler half of the legal minimum. It also gives a person who is about to delete their account their own cards first.

**Independent Test**: build a person with one of each kind of record, plus a second member in a shared deck. Download the export. Every kind of record is there, nothing about the second member beyond what the first person already sees in the app, and no token, session id or push key.

**Acceptance Scenarios**:

1. **Given** a signed-in person, **When** they choose "Download my data", **Then** a single file downloads that holds every kind of record listed in FR-002, in one documented, machine-readable format.
2. **Given** a person who created cards in a shared deck, **When** they export, **Then** those cards are in the file as they are now, with their deck and categories named.
3. **Given** a shared deck with other members, **When** a person exports, **Then** the file names the deck and the person's role but lists no other member's name, username or address.
4. **Given** a person with send-in tokens, sessions and push subscriptions, **When** they export, **Then** the file lists each one (name, created, last used) but never the token, the session id or the push keys.
5. **Given** cards with images, **When** a person exports, **Then** the file names each image by a link that works for as long as the image is kept.

---

### User Story 2 - Delete my account (Priority: P1)

Noa decides to leave. In Settings, "Delete my account" explains what will happen: her personal deck and everything only she sees goes; cards she wrote in shared decks stay for the deck, credited to "Member"; she is signed out everywhere. It suggests downloading her data first. She confirms on purpose. She is signed out on every device, her sign-in link no longer works, and a short mail to her address confirms the account is closed.

**Why this priority**: the right to erasure, and the Phase 11.4 demo. Without it, every request still needs a person on our side.

**Independent Test** (the Phase 11.4 demo): export a test person, delete them, confirm their cards in a shared deck remain with "Member" as creator, and that signing in with their address no longer reaches the account.

**Acceptance Scenarios**:

1. **Given** a signed-in person, **When** they ask to delete their account, **Then** they see what will be removed and what stays, a link to download their data first, and a confirm step that cannot be triggered by a single accidental tap.
2. **Given** a confirmed deletion, **When** it completes, **Then** every session of the person ends, their send-in tokens and push subscriptions stop working, and asking for a sign-in link with their address does not reach the closed account.
3. **Given** cards the person created in shared or communal decks, **When** the account is deleted, **Then** those cards stay as they are and show the same placeholder creator as for a removed member.
4. **Given** the person's personal deck, **When** the account is deleted, **Then** the deck, its cards and their images are removed.
5. **Given** a deleted account, **When** erasure has run (FR-010), **Then** no record left anywhere in the app holds the person's address, names, username, location or avatar.
6. **Given** a deleted account, **When** another member opens a shared deck the person belonged to, **Then** the person is no longer in its member list, and the deck works as it did.

---

### User Story 3 - Decks I own with other people (Priority: P1)

Noa owns a shared family deck with her brother as co-owner, and a small shared deck with a friend who is only an editor. Deleting her account must not silently take either deck away from the people in it.

**Why this priority**: the community deck is owned by one account. A careless rule here deletes the community's deck or leaves it with no owner.

**Independent Test**: prepare a person who owns a shared deck with a co-owner, a shared deck with a reader only, and a shared deck with no other member. Ask to delete the account and check each deck against FR-007.

**Acceptance Scenarios**:

1. **Given** the person's account owns a shared or communal deck with other members, **When** they ask to delete their account, **Then** the deck is handled as FR-007 says, and the person is told before confirming.
2. **Given** a shared deck with no other member, **When** the account is deleted, **Then** the deck is removed like the personal deck.

---

### Edge Cases

- **A person who is a platform admin**: deleting is refused while they are on the admin list, which is set in deployment config; they are told to have it changed first.
- **Pending proposals** the person made in other decks are discarded with the account; published cards stay (Story 2).
- **Invites the person sent** that are still pending, and invite links they created, stop working (an invite already works only while its inviter can invite, D531).
- **Invites addressed to the person's address** that are still pending are cancelled, so the address stops sitting in those decks.
- **Re-registering**: after deletion the same address may register again as a new, empty account through the normal registration gate (waitlist mode puts it on the waitlist). Nothing of the old account comes back.
- **Username**: the released username is held as when a person changes it (`USERNAME_HOLD_DAYS`), so nobody can take it at once and pass for the person.
- **The person is the inviter on others' memberships or the reviewer of shares**: those records keep working with no inviter or reviewer shown.
- **Reminders and events** the person created in shared decks stay as cards (Story 2); notices meant for the person stop.
- **Export of a large account**: the export still downloads within SC-001. Images are linked, not embedded.
- **Offline**: export and delete need a connection; the app says so instead of queueing them.
- **Deleting with the app open on another device**: that device's next request finds the session gone and shows the signed-out screen.
- **Hebrew decks**: Settings is deckless and stays English (054). The "Member" placeholder on a Hebrew deck reads as it does today.

## Requirements *(mandatory)*

### Functional Requirements

**Export**

- **FR-001**: A signed-in person MUST be able to download, from Settings and without anyone's help, one file with their data, in a documented, structured, machine-readable format.
- **FR-002**: The export MUST hold: the profile (address, username, names, location, avatar link), settings and the analytics consent history, the registration door and date; memberships (deck, role, joined); every card they created that still exists, in its current state, with deck, categories and sources, and the personal deck in full; favorites; reminders and event mutes; survey answers; shares they sent and their outcome; invites and invite links they sent; their search history; sessions, push subscriptions and send-in tokens as descriptions only; sign-in identities (058) as descriptions only.
- **FR-003**: The export MUST NOT hold another person's address, name, username or profile beyond what the requester already sees in the app, and MUST NOT hold any credential (session id, token, push key) or keyed hash.
- **FR-004**: Export MUST be limited per person (an operator-tunable limit), so that it cannot be used to load the service.

**Delete**

- **FR-005**: A signed-in person MUST be able to delete their own account from Settings, after a screen that says what is removed and what stays, links to the export, and asks for a deliberate confirmation.
- **FR-006**: When deletion is confirmed, the account MUST close at once: every session ends, send-in tokens and push subscriptions stop, sign-in by link (and by any 058 identity) no longer reaches it, and the person leaves every deck's member list.
- **FR-007**: A shared or communal deck owned by the account that has other members MUST NOT be deleted or left without an owner by this feature. [NEEDS CLARIFICATION: what happens to it? Provisional answer: deletion is refused until each such deck is deleted by the person or has no other members, and the screen lists them. Without a transfer, the community deck's owner could not leave.]
- **FR-008**: The personal deck, and shared decks with no other member, MUST be removed with the account, with their cards and images.
- **FR-009**: Cards the person created in decks that stay MUST remain, unchanged, and show the existing placeholder creator. The person's pending proposals MUST be discarded.
- **FR-010**: The person's identifying data MUST be erased, not only marked: address, names, username, location and avatar (including the uploaded photo), on the user and on every record that carries them (pending invites to the address, sign-in links, the waitlist entry). Records that outlive the person (cards, activity log, survey answers, shares, search and model-call logs) MUST keep no link that leads back to them. [NEEDS CLARIFICATION: is erasure immediate on confirm, or after a short grace window in which the person can undo it? Provisional answer: sign-in and sessions end at once; erasure runs after a short window (e.g. 7 days) in which the person can ask to undo it by mail, since a stolen session could otherwise destroy an account for good.]
- **FR-011**: The member id held by self-hosted analytics MUST stop leading to a person once the account is erased.
- **FR-012**: The person MUST receive a mail at their address confirming the account is closed (and, with a grace window, how to undo it and until when). No other mail goes to that address afterwards.
- **FR-013**: A platform admin MUST NOT be able to delete their own account while on the admin list.

**Coverage**

- **FR-014**: Every kind of stored record that names or points at a person MUST be classified as exported, erased or kept unlinked, with a reason. Adding a new kind of personal record without a classification MUST fail the test suite.
- **FR-015**: Backups and logs are outside the self-serve flow. Erased data MUST leave backups when they rotate out, and the privacy notice (E7a) MUST say how long that takes.

### Accountability

- **Export** is a person's request about their own data: one decision event per request (`outcome` served or limited, ids only).
- **Delete** is a decision about a person: the request, a refusal (owned decks, admin), the close and the erasure each write a decision event or a same-transaction audit row, with ids or keyed hashes only and never the address, so the record survives erasure. The plan's Accountability table says how each is watched, including an alert if an erasure does not complete.

### Key Entities

- **Data export**: one file per request, the person's own records grouped by kind, with a format description.
- **Account deletion**: the person's confirmed request, its time, its state (closed, erased, and with a grace window, undone) and what it removed; kept without identifying data.
- **Personal data classification**: for every kind of stored record, whether it is exported, erased or kept unlinked, and why.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person with a year of normal use (a few hundred cards) gets the export within 30 seconds of asking.
- **SC-002**: The export holds every kind of record in FR-002 for a fully populated test person, and none of a second member's identifying data.
- **SC-003**: After deletion, signing in with the address fails to reach the account on the first try, and no session, token or push subscription of the account works.
- **SC-004**: After erasure, a search of every table for the person's address, names and username finds nothing.
- **SC-005**: Cards the person wrote in a shared deck are all still there after deletion, each showing the placeholder creator.
- **SC-006**: The person finishes export and delete without contacting anyone, each in under 2 minutes.

## Assumptions

- "Deleted user" in PLAN.md is read as the existing placeholder creator ("Member", no avatar, as for a removed member); no new label.
- Published cards in shared decks are the deck's content and stay (PLAN.md Phase 11.4). A person who wants them gone deletes them first, where their role allows, or asks through E7a.
- Correction is not self-serve here: the profile is already editable, and anything else goes through E7a.
- No deck ownership transfer exists today. Adding one is a question for FR-007, not a default.
- The export is one file; images are linked, not copied into it.
- Sessions are the only credential, so the confirm step is the guard. The plan chooses its mechanism.
- Settings stays English (deckless surface, 054).
- E7a (privacy notice and contact) is not done; it is a dependency for FR-015's wording, not part of this feature.
- If 058 (Google sign-in) merges first, its identities are covered as FR-002, FR-006 and FR-010 say.
- MCP connections and tokens (PLAN Phase 13) do not exist yet; when they do, that feature adds them to the classification (FR-014).
