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

## Clarifications

### Session 2026-12-06

- Q: Is erasure immediate on confirm, or after an undo window (FR-010)? → A: After an undo window (FR-020–FR-022). Sign-in stops at once; the data is erased when the window ends.
- Q: What happens to a shared or communal deck the account owns that has other members (FR-007)? → A: Add handing a deck over as its own action, treated as dangerous. On deletion, a co-owner takes the deck by default. With no co-owner, the deck goes to the platform admins, who decide which member gets it.

### Session 2026-12-07

- Q: After an undo, does the person get back decks that were handed over or left waiting when the account closed (FR-017, FR-021)? → A: Yes, only within the undo window: they come back as a co-owner of each such deck. The deck stays with its heir, or waiting.
- Q: Are the person's pending proposals removed at close or at erasure (FR-009)? → A: At erasure. During the window they stay, like every other record (FR-020).
- Q: What happens to a deck the person owns with no co-owner (FR-007, FR-008)? → A: The delete screen says plainly what will happen to it: a deck with members waits for an admin to choose its owner; a deck with no other member goes offline at once, comes back on undo, and is deleted at erasure. The person may instead choose any member of the deck to inherit it. To close the account while any deck waits or goes offline, they must first confirm explicitly that they understand what happens to those decks.
- Q: Does the export include invite links the person created (FR-002)? → A: No. It includes the address invites they sent, without the address.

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

Noa decides to leave. In Settings, "Delete my account" explains what will happen: her personal deck and everything only she sees goes; cards she wrote in shared decks stay for the deck, credited to "Member"; she is signed out everywhere. It suggests downloading her data first. She confirms on purpose. She is signed out on every device, her sign-in link no longer works, and a short mail to her address confirms the account is closed, with a link to undo it within 7 days. After that, everything that identifies her is erased.

**Why this priority**: the right to erasure, and the Phase 11.4 demo. Without it, every request still needs a person on our side.

**Independent Test** (the Phase 11.4 demo): export a test person, delete them, confirm their cards in a shared deck remain with "Member" as creator, and that signing in with their address no longer reaches the account.

**Acceptance Scenarios**:

1. **Given** a signed-in person, **When** they ask to delete their account, **Then** they see what will be removed and what stays, a link to download their data first, and a confirm step that cannot be triggered by a single accidental tap.
2. **Given** a confirmed deletion, **When** it completes, **Then** every session of the person ends, their send-in tokens and push subscriptions stop working, and asking for a sign-in link with their address does not reach the closed account.
3. **Given** cards the person created in shared or communal decks, **When** the account is deleted, **Then** those cards stay as they are and show the same placeholder creator as for a removed member.
4. **Given** the person's personal deck, **When** erasure has run, **Then** the deck, its cards and their images are removed.
5. **Given** a closed account within its undo window, **When** the person opens the undo link from the closing mail, **Then** the account reopens as it was, they are signed in, and nothing was erased.
6. **Given** a closed account whose undo window has ended, **When** erasure has run (FR-010), **Then** no record left anywhere in the app holds the person's address, names, username, location or avatar.
7. **Given** a deleted account, **When** another member opens a shared deck the person belonged to, **Then** the person is no longer in its member list, and the deck works as it did.

---

### User Story 3 - Decks I own with other people (Priority: P1)

Noa owns a shared family deck with her brother as co-owner, and a small shared deck with a friend who is only an editor. Deleting her account must not silently take either deck away from the people in it. The delete screen lists both: the family deck goes to her brother (she could pick any other member instead), and for the small deck, which has no co-owner, she can choose her friend to inherit it. If she leaves it, the screen tells her plainly that the platform admins will choose its new owner among its members, and she must confirm that she understands before she can close her account.

**Why this priority**: the community deck is owned by one account. A careless rule here deletes the community's deck or leaves it with no owner.

**Independent Test**: prepare a person who owns a shared deck with a co-owner, a shared deck with only a reader, and a shared deck with no other member. Delete the account. The first deck belongs to the co-owner, the second waits for an admin and keeps working for its reader, and the third is gone. An admin assigns the second to its reader.

**Acceptance Scenarios**:

1. **Given** the person's account owns a shared or communal deck with at least one co-owner, **When** they open the delete screen, **Then** it names the co-owner who will take the deck (the longest-standing one by default) and lets them choose any other accepted member instead.
2. **Given** a confirmed deletion, **When** it completes, **Then** each deck with a chosen heir belongs to that member, who is told so, and nothing else about the deck changes.
3. **Given** a deck with other members but no co-owner, **When** the person opens the delete screen, **Then** they can choose any of its accepted members to inherit it; if they choose none, the screen says the deck will wait for the platform admins to choose an owner, and the account cannot be closed until they confirm that they understand.
4. **Given** a deck with other members, no co-owner and no heir chosen, **When** the account is deleted, **Then** the deck waits for an owner: its members keep using it with their roles, and the platform admins are told.
5. **Given** a deck waiting for an owner, **When** a platform admin assigns one of its accepted members, **Then** that member owns the deck and is told so.
6. **Given** a shared or communal deck with no other member, **When** the person opens the delete screen, **Then** it says the deck goes offline now and is deleted when the undo window ends, and the account cannot be closed until they confirm that they understand. **When** the account is closed, **Then** the deck is offline (and off its public pages); on undo it is back; at erasure it is removed like the personal deck.
7. **Given** a deck that was handed over or left waiting when the account closed, **When** the person undoes the deletion within the window, **Then** they are a co-owner of that deck again, and it stays with its heir or waiting.

---

### User Story 4 - Hand a deck over (Priority: P2)

Dan has run the community deck for a year and is stepping back. In the deck's settings he chooses "Hand over this deck", picks Maya, a co-owner, from its members, reads that he will no longer own the deck and cannot take it back himself, and confirms on purpose. Maya now owns it and is told so; Dan stays on as a co-owner.

**Why this priority**: deletion needs it (Story 3), and an owner who wants to step back without leaving needs it on its own. It is P2 because the delete path covers the urgent case.

**Independent Test**: as the owner of a shared deck with a co-owner and a reader, hand the deck over to the reader. The reader owns it, can delete it, and the former owner is a co-owner who cannot.

**Acceptance Scenarios**:

1. **Given** the owner of a shared or communal deck, **When** they choose "Hand over this deck", **Then** they pick one of its accepted members and see a warning that ownership, including the right to delete the deck, passes to that member and only the new owner can hand it back.
2. **Given** a confirmed hand-over, **When** it completes, **Then** the chosen member owns the deck, the former owner holds a co-owner membership, and the new owner is told.
3. **Given** a co-owner who is not the owner, or a personal deck, **When** they look for the hand-over, **Then** it is not offered.

---

### Edge Cases

- **A person who is a platform admin**: deleting is refused while they are on the admin list, which is set in deployment config; they are told to have it changed first.
- **Pending proposals** the person made in other decks stay during the undo window and are discarded at erasure; published cards stay (Story 2).
- **Invites the person sent** that are still pending, and invite links they created, stop working (an invite already works only while its inviter can invite, D531).
- **Invites addressed to the person's address** that are still pending are cancelled, so the address stops sitting in those decks.
- **Re-registering**: after erasure the same address may register again as a new, empty account through the normal registration gate (waitlist mode puts it on the waitlist). Nothing of the old account comes back.
- **Username**: the released username is held as when a person changes it (`USERNAME_HOLD_DAYS`), so nobody can take it at once and pass for the person.
- **The person is the inviter on others' memberships or the reviewer of shares**: those records keep working with no inviter or reviewer shown.
- **Reminders and events** the person created in shared decks stay as cards (Story 2); notices meant for the person stop.
- **Export of a large account**: the export still downloads within SC-001. Images are linked, not embedded.
- **Offline**: export and delete need a connection; the app says so instead of queueing them.
- **Deleting with the app open on another device**: that device's next request finds the session gone and shows the signed-out screen.
- **Hand-over and the undo window**: decks handed over or left waiting when the account closed stay with their new owner, or waiting, even if the deletion is later undone; the person is back as a co-owner of each (FR-021).
- **The chosen heir leaves, is removed or deletes their own account before the person confirms**: the confirm fails, and the delete screen shows the decks again with what will now happen.
- **No platform admin is configured**: a deck still waits for an owner and keeps working, and the operator alert (Accountability) still fires.
- **A waiting deck loses its last other member**: it stays waiting until an admin acts; the admin may then also delete it.
- **A public communal deck that is waiting** stays public and unchanged.
- **Hebrew decks**: Settings is deckless and stays English (054). The "Member" placeholder on a Hebrew deck reads as it does today.

## Requirements *(mandatory)*

### Functional Requirements

FR ids are stable once referenced, so they are grouped by topic, not numbered in order.

**Export**

- **FR-001**: A signed-in person MUST be able to download, from Settings and without anyone's help, one file with their data, in a documented, structured, machine-readable format.
- **FR-002**: The export MUST hold: the profile (address, username, names, location, avatar link), settings and the analytics consent history, the registration door and date; memberships (deck, role, joined); every card they created that still exists, in its current state, with deck, categories and sources, and the personal deck in full; favorites; reminders and event mutes; survey answers; shares they sent and their outcome; invites they sent to an address (not invite links); their search history; sessions, push subscriptions and send-in tokens as descriptions only; sign-in identities (058) as descriptions only.
- **FR-003**: The export MUST NOT hold another person's address, name, username or profile beyond what the requester already sees in the app, and MUST NOT hold any credential (session id, token, push key) or keyed hash.
- **FR-004**: Export MUST be limited per person (2 per hour, a code constant), so that it cannot be used to load the service.

**Delete**

- **FR-005**: A signed-in person MUST be able to delete their own account from Settings, after a screen that says what is removed and what stays, links to the export, and asks for a deliberate confirmation.
- **FR-006**: When deletion is confirmed, the account MUST close at once: every session ends, send-in tokens and push subscriptions stop, sign-in by link (and by any 058 identity) no longer reaches it, and the person leaves every deck's member list.
- **FR-007**: A shared or communal deck owned by the account that has other members MUST NOT be deleted by the account deletion. On confirm it MUST be handed over (FR-016) to the heir the person chose on the delete screen, who can be any of its accepted members. If the deck has a co-owner, an heir is required, by default the longest-standing co-owner. If it has none, the person may leave it without an heir, and it MUST then wait for an owner (FR-018). The delete screen MUST list each owned deck and say plainly what will happen to it.
- **FR-008**: The personal deck, and shared or communal decks with no other member, MUST be removed with their cards and images at erasure. Such a shared or communal deck MUST go offline (out of every read and its public pages) when the account closes, and come back on undo.
- **FR-023**: When any deck will wait for an owner or go offline, the account MUST NOT close until the person has confirmed, separately from the deletion confirm, that they understand what happens to those decks. The server MUST refuse a close without that confirmation.
- **FR-009**: Cards the person created in decks that stay MUST remain, unchanged, and show the existing placeholder creator. The person's pending proposals MUST be discarded at erasure (they stay through the undo window).
- **FR-010**: The person's identifying data MUST be erased, not only marked: address, names, username, location and avatar (including the uploaded photo), on the user and on every record that carries them (pending invites to the address, sign-in links, the waitlist entry). Records that outlive the person (cards, activity log, survey answers, shares, search and model-call logs) MUST keep no link that leads back to them. Erasure MUST run when the undo window (FR-020) ends, not before.
- **FR-011**: The member id held by self-hosted analytics MUST stop leading to a person once the account is erased.
- **FR-012**: The person MUST receive a mail at their address confirming the account is closed, with an undo link and the date the window ends. No other mail goes to that address afterwards.
- **FR-020**: Between closing and erasure there MUST be an undo window of 7 days (a code constant; changing it is a code change). During it the account stays closed (FR-006), the personal deck and every record stay as they were, and nothing is erased.
- **FR-021**: Opening the undo link before the window ends MUST reopen the account as it was at closing and sign the person in. Sessions, send-in tokens and push subscriptions do not come back. Decks already handed over or waiting stay so, and the person is a co-owner of each again; decks that went offline come back. After the window the link MUST say the account no longer exists and do nothing.
- **FR-022**: During the window the address MUST NOT register a new account, and a sign-in request for it MUST be answered as any other request, sending nothing new.
- **FR-013**: A platform admin MUST NOT be able to delete their own account while on the admin list.

**Hand-over**

- **FR-016**: The owner of a shared or communal deck MUST be able to hand it over to one of its accepted members. It is a dangerous action: a screen says that ownership, including deleting the deck, passes to that member and only they can hand it back, and asks for a deliberate confirmation. Co-owners and personal decks are never offered it.
- **FR-017**: After a hand-over, the chosen member owns the deck, the former owner keeps a co-owner membership (when their account is closing, it is hidden during the undo window, back on undo and gone at erasure), and everything else about the deck (cards, categories, members, roles, invites, public status, language) is unchanged. The new owner is told by mail.
- **FR-018**: A deck waiting for an owner MUST keep working for its members with their current roles. Nobody can delete it or hand it over until it has an owner. The platform admins MUST be told when a deck starts waiting.
- **FR-019**: A platform admin MUST be able to see the decks waiting for an owner and assign one of each deck's accepted members as its owner. The assigned member is told by mail.

**Coverage**

- **FR-014**: Every kind of stored record that names or points at a person MUST be classified as exported, erased or kept unlinked, with a reason. Adding a new kind of personal record without a classification MUST fail the test suite.
- **FR-015**: Backups and logs are outside the self-serve flow. Erased data MUST leave backups when they rotate out, and the privacy notice (E7a) MUST say how long that takes.

### Accountability

- **Export** is a person's request about their own data: one decision event per request (`outcome` served or limited, ids only).
- **Hand-over** (by the owner, on account deletion, or by an admin) changes who controls a deck: a same-transaction audit row with deck, from, to and why (owner, deletion default, deletion choice, admin), ids only. A deck starting to wait for an owner writes a decision event, and an alert fires when one has waited longer than an operator-tunable time.
- **Delete** is a decision about a person: the request, a refusal (owned decks, admin), the close and the erasure each write a decision event or a same-transaction audit row, with ids or keyed hashes only and never the address, so the record survives erasure. The plan's Accountability table says how each is watched, including an alert if an erasure does not complete.

### Key Entities

- **Data export**: one file per request, the person's own records grouped by kind, with a format description.
- **Account deletion**: the person's confirmed request, its time, its state (closed, erased, and with a grace window, undone) and what it removed; kept without identifying data.
- **Deck hand-over**: a change of a deck's owner, with who handed it, to whom, when and why.
- **Deck waiting for an owner**: a shared or communal deck whose owning account was closed without choosing an heir; it has members but no owner until an admin assigns one.
- **Personal data classification**: for every kind of stored record, whether it is exported, erased or kept unlinked, and why.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person with a year of normal use (a few hundred cards) gets the export within 30 seconds of asking.
- **SC-002**: The export holds every kind of record in FR-002 for a fully populated test person, and none of a second member's identifying data.
- **SC-003**: After deletion, signing in with the address fails to reach the account on the first try, and no session, token or push subscription of the account works.
- **SC-004**: After erasure, a search of every table for the person's address, names and username finds nothing.
- **SC-005**: Cards the person wrote in a shared deck are all still there after deletion, each showing the placeholder creator.
- **SC-006**: The person finishes export and delete without contacting anyone, each in under 2 minutes.
- **SC-007**: No account deletion ever deletes a deck that still has other members; every such deck ends owned by one of its members or in the admins' waiting list.

## Assumptions

- "Deleted user" in PLAN.md is read as the existing placeholder creator ("Member", no avatar, as for a removed member); no new label.
- Published cards in shared decks are the deck's content and stay (PLAN.md Phase 11.4). A person who wants them gone deletes them first, where their role allows, or asks through E7a.
- Correction is not self-serve here: the profile is already editable, and anything else goes through E7a.
- Hand-over is added by this feature (Clarifications). Any accepted member can be chosen when an owner hands a deck over; on deletion any accepted member can be the heir (a co-owner by default), and with no co-owner and no heir chosen, an admin chooses. The receiving member is told, but does not have to accept.
- The admin assignment lives in the existing platform admin area; a fuller back office is H14.
- The export is one file; images are linked, not copied into it.
- Sessions are the only credential, so the confirm step is the guard. The plan chooses its mechanism.
- Settings stays English (deckless surface, 054).
- E7a (privacy notice and contact) is not done; it is a dependency for FR-015's wording, not part of this feature.
- If 058 (Google sign-in) merges first, its identities are covered as FR-002, FR-006 and FR-010 say.
- MCP connections and tokens (PLAN Phase 13) do not exist yet; when they do, that feature adds them to the classification (FR-014).
