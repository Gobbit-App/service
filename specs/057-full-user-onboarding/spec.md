# Feature Specification: Invited people learn they are full users

**Feature Branch**: `057-full-user-onboarding`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "H8 from community-go-list.md — Onboarding (the rest of H8 after 053, PLAN.md Phase 16 item 4). Someone who first met Gobbit through a communal or shared deck learns that they are a full user: they have a personal deck, can save their own cards and can start decks of their own. Lands them on the inviting deck first. Needed for stage 4."

Roadmap: the first communal deck launch, stage 4 (waitlist cohort), item 3: [`community-go-list.md`](../../community-go-list.md) H8 (G19), [`PLAN.md`](../../PLAN.md) Phase 16 item 4. Builds on [`053-invited-first-run`](../053-invited-first-run/spec.md) (the welcome on the invited deck), [`055-one-registration-flow`](../055-one-registration-flow/spec.md) (registration doors and where each one lands) and [`054-hebrew-chrome`](../054-hebrew-chrome/spec.md) (deck language). H13 (finish your profile) and Track J (custom domain) are separate features; H10 is answered here only as far as this feature's own link goes (FR-011).

## Background

Every registered person is a full Gobbit user (decided Nov 16, G19). Whoever invited them and whatever deck came with the invite, registering gives them an account and a personal deck ("My deck" at `/d/me`) where they can save their own cards and from where they can start decks of their own. Nothing tells them so.

What a person invited to the community deck sees today, and what stays:

- **Landing on the invited deck.** Opening a deck invite mail, joining by link or opening a waitlist invite that carries a deck registers the person and opens that deck (055 FR-005). A sign-in link or a waitlist invite with no deck opens the personal deck instead.
- **053's welcome.** On first arrival at an invited deck, after the consent question, a one-time welcome names the deck, the inviter and the role, and points at categories and search. Then "How to browse" shows once on Browse. 053 promises nothing else to decide on day one.
- **Readers land in Browse** (D268), which has no deck header. "My deck" appears only in the deck switcher in the deck header on card lists, next to "All decks". The deck list is where a new deck starts (the + in the bottom bar).
- **An empty personal deck** says only "No cards yet. Cards added to this deck will show up here." It does not say that only its owner sees it, or that the person can start a deck to share.
- **Registration records the door** (`deck_invite`, `link_invite`, `waitlist_invite`, `open_sign_in`; 055), so the app knows who came in through someone else's deck.

So a reader of the community deck can use Gobbit for months without learning that they have a deck of their own.

## Clarifications

### Session 2026-12-02

- Q: When should the "you have a deck of your own" note first appear on the invited deck? → A: On a later day: the first open of the deck after a day has passed since its welcome was closed; never on the same visit as the welcome.
- Q: Should people invited before this feature ships (the alpha testers) also see the note? → A: Yes: any account registered through an invite, before or after release, that matches FR-001; accounts with no recorded door are left out.
- Q: Should people whose sign-up opened their personal deck first (a sign-in link with an invite waiting, or a waitlist invite with no deck) still get the note once they accept a deck invite? → A: Yes, under the same rules. The note's copy is written for anyone: it presents what a deck of your own offers (a light, inviting pitch), not "you haven't found your deck yet", so it never reads as aimed at people who missed it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The inviting deck mentions your own deck, after day one (Priority: P1)

Dana joined the community deck through a curator's link on Monday, closed the welcome and read a few cards. On Wednesday she opens the app, which lands on the community deck as before. Above the cards, a short note in Hebrew (the deck's language) sells her on her own deck: a private place for the things she wants to keep, only for her, and the start of decks she can share with family or friends. It has two actions: "Open my deck" and "Got it". She taps "Open my deck" and her personal deck opens. The note never comes back, on her phone or her laptop.

**Why this priority**: this is the feature. The cohort comes in through the community deck, and this note is how they learn that Gobbit is theirs too. Keeping it off day one protects 053's "nothing else to decide on day one".

**Independent Test**: register a person through a deck invite and close the welcome. On the same day the deck shows no note. On a later day the deck shows the note. "Open my deck" opens the personal deck. After either action, no device shows the note again.

**Acceptance Scenarios**:

1. **Given** a person who registered through an invite that brought them a shared or communal deck, and who closed that deck's welcome on an earlier day, **When** they open that deck, **Then** a note presents what their own deck offers: their own cards, which only they see, and decks they can start to share. It offers "Open my deck" and a way to dismiss it.
2. **Given** the note, **When** the person chooses "Open my deck", **Then** their personal deck opens and the note is done for them.
3. **Given** the note, **When** the person dismisses it, **Then** it closes, the deck shows as it does today and the note is done for them.
4. **Given** a person for whom the note is done, **When** they open any deck, on this or another device, **Then** the note does not show.
5. **Given** a person on the same day they closed the welcome, **When** they open the deck again, **Then** the note does not show.
6. **Given** a reader in Browse, where they land, **When** the note shows, **Then** it shows there, without covering the cards or the category list, and without asking them to choose anything to keep reading.
7. **Given** the inviting deck's language is Hebrew, **When** the note shows, **Then** it is in Hebrew, right to left. On an English deck it is in English.

---

### User Story 2 - The personal deck explains itself (Priority: P1)

Dana's personal deck opens empty. Instead of "No cards yet", it says this is her own deck, that only she sees what she keeps here, and offers two things to do: add a first card, or start a new deck she can share with people she invites.

**Why this priority**: the note in Story 1 sends people here. An empty deck that says nothing loses them at the moment they arrive.

**Independent Test**: open an empty personal deck. It says only its owner sees it, and offers adding a card (opens the card editor on this deck) and starting a deck (opens the new-deck form). Once it holds a card, it shows its cards as today.

**Acceptance Scenarios**:

1. **Given** a personal deck with no cards, **When** its owner opens it, **Then** it says this is their own deck and only they see it, and offers "Add a card" and "Start a deck to share".
2. **Given** that empty personal deck, **When** the owner chooses "Add a card", **Then** the card editor opens for the personal deck.
3. **Given** that empty personal deck, **When** the owner chooses "Start a deck to share", **Then** the new-deck form opens, as it does from the deck list today.
4. **Given** a personal deck with at least one card, **When** its owner opens it, **Then** it shows the cards as today and no explanation.
5. **Given** a shared or communal deck with no cards, **When** a member opens it, **Then** its empty state is unchanged.

---

### User Story 3 - Only people who need it see it (Priority: P1)

The note is for people who came in through someone else's deck and have not found their own yet. Someone who signed up for themselves, who already keeps cards in their personal deck or who has started a deck never sees it.

**Why this priority**: telling a deck owner they can start decks is noise and makes the product look careless. It has to ship with the note.

**Independent Test**: for each of these, register or prepare a person and open their decks on a later day: open sign-in; an invited person who already added a card to their personal deck; an invited person who started a shared deck; an invited person whose only deck is the personal deck. None of them sees the note.

**Acceptance Scenarios**:

1. **Given** a person who registered through open sign-in, **When** they open any deck, **Then** the note does not show.
2. **Given** an invited person who has added a card to their personal deck, or whose account owns a shared or communal deck they started, **When** they open any deck, **Then** the note does not show.
3. **Given** an invited person whose registration opened the personal deck (a sign-in link with invites still pending, or a waitlist invite without a deck), **When** they later accept an invite and that deck's welcome has been closed on an earlier day, **Then** the note shows on that deck as in Story 1, unless 2 applies.
4. **Given** the personal deck, **When** anyone opens it, **Then** the note never shows there (Story 2 covers it).
5. **Given** a person who has several invited decks, **When** the note is due, **Then** it shows on whichever invited deck they open first and, once done, on none.

---

### Edge Cases

- **Welcome never closed**: the note waits until the deck's welcome has been closed on an earlier day; it never stands in for the welcome or shows beside it.
- **Same session across midnight**: "an earlier day" is a day boundary passed since the welcome was closed. Keeping the app open overnight shows the note on the next open of the deck, never in the middle of reading.
- **Members from before 053**, who never had a welcome to close: if they match FR-001, the note shows on their next open of an invited deck (FR-002).
- **The person leaves or is removed from the deck that would show the note**: it shows on another invited deck they still belong to, or not at all.
- **Offline**: the note uses only what the app already has. Dismissing it offline is kept and applied when the connection returns. "Open my deck" offline opens the personal deck as far as the offline cache allows, and counts as done.
- **A personal deck renamed** (owners can rename it): the note's text and the empty state say "your own deck" or use its current name, never "My deck" as the deck's name; the action label "Open my deck" is a phrase, not the name.
- **Role above reader on the inviting deck** (editor, maintainer, co-owner): the same note. It never says or implies that the person can or cannot add cards to the inviting deck.
- **Right-to-left names** inside the note show in their own direction (as 053, FR-009).
- **The empty personal deck is offline and was never loaded**: the existing offline state shows, not the explanation.

## Requirements *(mandatory)*

### Functional Requirements

**Who and when**

- **FR-001**: The note MUST show only to a person whose registration came through an invite (deck invite, link invite or waitlist invite; accounts registered before this feature count, accounts with no recorded door do not) and who has no card in their personal deck and whose account owns no shared or communal deck.
- **FR-002**: The note MUST show only on a shared or communal deck the person was invited to, and only when that deck's welcome (053) was closed on an earlier day, or, for a membership accepted before 053 that never had a welcome, from its next open. It MUST NOT show on the same visit as the consent question, the welcome or "How to browse".
- **FR-003**: The note MUST show at most once per person: after "Open my deck" or a dismissal, it MUST NOT show again on any deck or device.
- **FR-004**: The note MUST NOT be an overlay or ask for a choice: the deck stays readable and usable around it, in Browse and on card lists.

**What it says**

- **FR-005**: The note MUST present, in one or two short, inviting sentences, what the person gains from their own deck: a private place for their own cards, which only they see, and the start of decks they can share. It MUST read as an offer to anyone, not as a reminder to someone who has missed their deck (no "you haven't…", "don't forget…" or "did you know you have…"). It MUST NOT talk about adding cards to the deck it shows on.
- **FR-006**: The note MUST offer "Open my deck", which opens the person's personal deck, and a dismissal.
- **FR-007**: The note MUST use the language of the deck it shows on (English or Hebrew, 054), with whole-sentence copy and a right-to-left frame for Hebrew.

**The personal deck**

- **FR-008**: An empty personal deck MUST say that it is the person's own deck and that only they see it, and MUST offer adding a card (the card editor on that deck) and starting a deck (the existing new-deck form).
- **FR-009**: Once the personal deck holds a card, its card list MUST be as today. Empty shared and communal decks MUST keep today's empty state.
- **FR-010**: The personal deck's copy stays English (personal decks stay `en`, 054).

**Reach and behaviour**

- **FR-011**: "Open my deck" MUST lead to the personal deck in the main app. When Track J serves a deck on its own domain, where a session acts on that deck only (H10), this action is the way such a member reaches their personal deck, and the Track J spec MUST keep it leading to the main app rather than showing the personal deck on the custom domain.
- **FR-012**: The note and the empty-state actions MUST be reachable and usable by keyboard and screen reader.
- **FR-013**: Dismissing the note offline MUST be kept and applied when the connection returns.
- **FR-014**: Nothing else about registration, invites, landing, the welcome or "How to browse" changes.

### Accountability

- **Who gets the note** is a choice about a person's experience made from facts the service already holds: the registration door, cards in the personal deck, deck ownership and the welcome's closing time. The plan MUST say how this is recorded and watched under constitution VIII (for example a decision event when the note is first shown, with ids only).
- **Marking the note done** ("Open my deck" or the dismissal) is the person's own action on their own record; it is stored with the person, not per device, and recorded as the plan's Accountability table says.
- No analytics events beyond the screen views the app already sends under the consent rules.

### Key Entities

- **Own-deck note**: a one-time, non-blocking note on an invited deck presenting what the person's own deck offers, with "Open my deck" and a dismissal.
- **Note done**: the fact that a person has acted on the note. It belongs to the person (not a membership or a device) and never resets.
- **Personal deck empty state**: what an empty personal deck says and offers; for every owner of an empty personal deck, invited or not.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every person who matches FR-001 sees the note on their first open of an invited deck on a day after closing its welcome (or, with a membership from before 053, on their next open).
- **SC-002**: From the note, the person reaches their personal deck in one tap; from an empty personal deck, the card editor or the new-deck form in one tap.
- **SC-003**: Zero people see the note on the day they first arrive, beside the welcome, the consent question or "How to browse".
- **SC-004**: Zero people outside FR-001 (open sign-in registrations, people with a card in their personal deck, deck owners) see the note.
- **SC-005**: A person sees the note at most once in total, across all their decks and devices.
- **SC-006**: In the cohort walkthrough, invited testers asked a week after joining can say they have a deck of their own and where to find it.

## Assumptions

- **From a later day, not right after the welcome** (clarified 2026-12-02): 053 promises nothing else to decide on day one, and a note under a welcome that has just closed is noise. The other option, a line inside the welcome or a note straight after it, reaches people who never come back but crowds the first visit.
- **Accounts registered through an invite before this feature ships count** (clarified 2026-12-02): the alpha testers came in through invites before H8 and are exactly the people who have not found their personal deck. The note is one non-blocking message, so showing it once to them costs little. Accounts with no recorded door (from before the door was recorded) are left out.
- **"Has found their own deck" is read from data already held**: a card in the personal deck (any card there that is not deleted, archived included), or ownership of a shared or communal deck. Merely having opened the personal deck is not recorded today and is not tracked by this feature.
- **The empty personal deck copy changes for everyone**, not only invited people: it is a better empty state for any owner, and it adds no tracking.
- **People whose registration opened the personal deck get the note too** once they accept an invite (Story 3, scenario 3; clarified 2026-12-02). They may have seen their deck already, which is why the note's copy is an offer about what the deck gives them, not a pointer to something they missed (FR-005).
- **One note in total**, not one per invited deck: the fact it teaches is about the person, not the deck.
- **The welcome (053) is unchanged**: it stays about the deck.
- **The deck switcher and deck list are unchanged**: "My deck" stays where it is. The note links straight to the personal deck, so a reader in Browse does not have to find the switcher.
- **Out of scope**: H13 (finish your profile, any checklist, tour or progress), Track J itself, Hebrew for the personal deck or the rest of the reader (E2b part 2), any change to who may create decks, and teaching sharing or importing into the personal deck.
- **E2E tier**: full, for the plan to confirm. The note is a secondary journey that shows only from a later day; the `@smoke` invite journey (052/053) is unaffected because the note never shows on the first day.
