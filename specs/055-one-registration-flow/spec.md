# Feature Specification: One registration flow, invites ride along

**Feature Branch**: `055-one-registration-flow`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Go-list item H7 (closes G18), feature 055: One registration flow, invites ride along. Anyone can be invited to a deck by email. A registered user gets the membership as today. An unregistered one goes through the same registration as someone arriving from the welcome page, and the invite travels with it: on completion the membership is created and the app opens on that deck. A waitlist invite can carry a deck and role the same way, in batches with a cohort size. No account exists until the person completes registration. Every invite, acceptance, expiry and refusal is a decision event. To settle in the spec: whether a deck invite skips waitlist approval (today it does, and the plan assumes it still does). Needed before stage 4 (waitlist cohort) at any real size."

Roadmap: the first communal deck launch, stage 4 (waitlist cohort), item 3: [`community-go-list.md`](../../community-go-list.md) H7, closing G18. Builds on [`052-invite-by-link`](../052-invite-by-link/spec.md) (a link invite already registers a new person only when they complete sign-in, and joins them in the same step) and [`053-invited-first-run`](../053-invited-first-run/spec.md) (the welcome on the deck after accepting). H8 (onboarding: invited people learn they are full users) and L4 (sign-in without magic links) come later and are not part of this feature.

## Background

Today there are three ways into Gobbit, and each creates the account at a different moment:

- **A deck invite by email address** creates the account the moment the owner sends it, before the invited person has done anything. The person may never open the mail; the account exists anyway, with a pending membership that never expires and no record of the invite as a decision.
- **A waitlist invite** from the admin screen also creates the account at invite time, with no deck. The person signs in to an empty personal deck, and a deck owner must invite them separately. Admins invite one entry at a time, so a cohort of a hundred is a hundred clicks plus a hundred deck invites, counted by hand (H4).
- **A link invite** (052) is the exception: no account exists until the person opens their sign-in mail, and registering and joining the deck happen in that one step.

What already exists and stays as is:

- The registration gate: while registration is waitlist-only, an unknown address asking to sign in joins the waitlist instead. Every account is created in one place and records how the person got in and who let them in (D222–D224, D241).
- A deck invite lets an unregistered address in even while registration is waitlist-only (D241), and so does a link invite (052).
- Registering any way other than a waitlist invite takes that address off the waitlist (D477).
- Inviting by username (an existing account only), link invites, re-invites replacing older ones, the invite mail, `INVITE_TTL_DAYS` and `WAITLIST_INVITE_TTL_DAYS`.
- Every account gets its personal deck on first sign-in; 053's welcome shows on a deck the person was invited to.
- No answer about a deck's members carries an address, except the typed address of a pending invite shown to its inviter (051).

## Clarifications

### Session 2026-11-29

- Q: While registration is waitlist-only, should a deck invite to an unregistered address let that person register without waitlist approval? → A: Yes. The deck owner vouches for them, as today (D241) and as link invites do (052).
- Q: Should a deck invite to someone who already has an account also expire, or keep waiting until accepted or cancelled as today? → A: It expires, on its own setting, separate from the invite TTL for unregistered addresses.
- Q: What should happen to accounts that invites created before this feature, where the person never signed in? → A: Leave them; no migration. SC-001 applies to invites sent after release.
- Q: If someone with waiting invites asks for a sign-in link from the ordinary sign-in form, which invite should the registration accept? → A: None. The link registers the account (the door is the newest waiting invite), lands on the personal deck, and leaves every deck invite pending.
- Q: Must a platform admin own a deck to attach it to a waitlist invite or cohort, or may any platform admin attach any communal deck? → A: Any platform admin may attach any communal deck; personal and shared decks are refused.

### Session 2026-12-01

- Q: Should an invite keep working after its inviter's account is deleted, or after they stop being an owner of the deck (a platform admin, for a waitlist invite)? → A: No. It stops working, as a link invite already does (052).
- Q: What may a deck carried by a waitlist invite grant, and to whom? → A: Reader or editor only, and only to an address with no account that is not a platform admin's. The deck's owners see it as a pending invite they can cancel; an owner's re-invite makes it the owner's invite.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A new person invited to a deck by mail registers through the invite (Priority: P1)

An owner invites dana@example.test, who has never used Gobbit, as a reader. Nothing is created for Dana yet except the invite. Dana opens the invite mail a day later and taps Accept. That is her registration: her account is created, the membership with the reader role is created with it, and the app opens on the deck with the 053 welcome. If Dana never opens the mail, the invite expires and Gobbit holds no account for her.

**Why this priority**: it is the core of G18. Accounts created for people who never came are the tangle this feature removes, and the deck invite is the most common way in.

**Independent Test**: invite an unregistered address to a deck. Before the mail is opened there is no account for that address. Opening the mail creates the account and the membership together and lands on the deck. An invite left unopened past its expiry leaves no account.

**Acceptance Scenarios**:

1. **Given** an address with no account, **When** an owner invites it to a deck, **Then** a pending invite exists and is shown in the deck's invites as today, and no account exists for that address.
2. **Given** that pending invite, **When** the person opens the invite mail and accepts, **Then** their account, personal deck and membership (with the invited role) are created together, the registration records that a deck invite brought them in and who sent it, and the app opens on that deck.
3. **Given** a pending invite to an address with no account, **When** it expires unopened, **Then** opening the mail afterwards creates nothing and tells the person the invite expired, and the owner sees the invite as expired and can invite again.
4. **Given** a pending invite to an address with no account, **When** an owner cancels it, **Then** the invite stops working and no account was ever created.
5. **Given** an address that already has an account, **When** an owner invites it, **Then** the membership is pending and accepted as today, and it expires unaccepted after the existing-account invite TTL; the owner sees it as expired and can invite again.
6. **Given** registration is waitlist-only, **When** a person with a pending deck invite asks for a sign-in link from the usual sign-in form instead of using the invite mail, **Then** they get a sign-in link (not the waitlist), and opening it creates their account and personal deck, recording the deck invite as the door, lands on the personal deck, and leaves the deck invite pending for them to accept.

---

### User Story 2 - An admin lets a waitlist cohort in with the deck attached (Priority: P1)

A platform admin opens the waitlist, chooses the "community" kind, a cohort size of 40, the communal deck and the reader role, and sees that 40 confirmed entries, oldest first, will be invited. They confirm. Each of the 40 gets a "You're in" mail naming the deck. Each person who opens it registers, becomes a reader of the deck and lands on it with the welcome. Nobody in the cohort has an account until they open their mail.

**Why this priority**: stage 4 is this action at real size. Without it the cohort is let in by hand, one entry and one deck invite at a time.

**Independent Test**: with more confirmed entries than the cohort size, invite a cohort with a deck and role. Exactly that many of the oldest confirmed entries become invited, each gets one mail, none has an account; opening a mail registers that person as a member of the deck and lands on it.

**Acceptance Scenarios**:

1. **Given** confirmed entries of a kind, **When** an admin chooses a kind, a cohort size, and optionally a deck and role, **Then** they see how many entries will be invited before confirming, and the oldest confirmed entries of that kind are the ones chosen.
2. **Given** a confirmed cohort, **When** the admin confirms, **Then** each chosen entry becomes invited and gets one mail, and no account is created for any of them.
3. **Given** a waitlist invite carrying a deck and role, **When** the person opens the mail, **Then** their account and personal deck are created with the membership, the registration records that a waitlist invite brought them in and which admin, and the app opens on the deck with the welcome.
4. **Given** a waitlist invite with no deck, **When** the person opens the mail, **Then** they register and land on their personal deck, as today.
5. **Given** a personal or shared deck, **When** an admin tries to attach it to a waitlist invite, **Then** they are refused and nothing is invited; any communal deck can be attached, whether or not the admin is a member.
6. **Given** a cohort size above the operator's maximum, or more than there are confirmed entries, **When** the admin chooses it, **Then** they are told the size that will actually be invited (the smaller of the request, the maximum and the confirmed entries) before confirming.
7. **Given** a single confirmed entry, **When** an admin invites it from its row as today, **Then** they can also attach a deck and role to that one invite.

---

### User Story 3 - One registration, whatever the door (Priority: P2)

Whether someone comes through a deck invite mail, a link invite, a waitlist invite or open sign-in, they go through the same registration: confirm the address by opening one mail, get an account and a personal deck, answer the consent question, and land where the invite points (the invited deck) or on their personal deck. The record of every account says which door they came through and who opened it.

**Why this priority**: it is what keeps the doors from drifting apart again and what L4 (Google, passwords) will plug into. It mostly falls out of stories 1 and 2; this story makes the shared behaviour explicit and checkable.

**Independent Test**: register once through each door (deck invite mail, link invite, waitlist invite with and without a deck, open sign-in where enabled). Each ends with an account, a personal deck, the consent question, the right landing deck, and a registration record naming the door and the person who let them in.

**Acceptance Scenarios**:

1. **Given** any of the doors, **When** a new person completes registration, **Then** they get exactly one account and one personal deck, and the steps after the mail (consent question, landing, welcome on an invited deck) are the same.
2. **Given** a person with several waiting invites to their address (two decks, or a deck and the waitlist), **When** they register through one of them, **Then** that invite is accepted, and the other deck invites wait for them as pending invites of their new account, accepted as today by opening their own mails.
3. **Given** a completed registration, **When** an operator reads the records, **Then** the account shows which door it came through and who invited or let it in.

---

### Edge Cases

- **Two invites to the same new address from two decks, opened in either order**: the first one opened registers the person; the second joins them to the second deck as an existing account. There is never more than one account per address.
- **A new person's invite is replaced by a re-invite**: only the newest mail works, as today; an older mail opened afterwards creates nothing.
- **The deck is deleted while an invite to a new address waits**: opening the invite creates no account and says the invite is no longer valid; with registration waitlist-only, the person is offered the waitlist.
- **A waitlist entry is invited, then the same address gets a deck invite and registers through it**: the waitlist entry is marked as registered through the deck invite, so the cohort count and the waitlist summary stay true.
- **A waitlist invite expires unopened**: no account exists; the entry stays invited and the admin can resend, which sends a new mail with the same deck and role.
- **Some mails in a cohort fail to send**: those entries are marked as not mailed and can be resent one by one; the rest of the cohort goes ahead.
- **Two admins invite overlapping cohorts at the same moment**: no entry is invited twice; the second cohort counts only entries still confirmed.
- **The inviter can no longer invite before the invite is opened** (their account is deleted, they are no longer an owner of the deck, or, for a waitlist invite, no longer a platform admin): the invite stops working; opening it creates nothing and says the invite is no longer valid, as a link invite already does (052). Another admin can resend a waitlist invite.
- **A confirmed waitlist entry whose address already has an account** (rare: an account holder can't join the waitlist, and registering elsewhere releases the entry): the waitlist invite goes out without the deck, and the admin is told why. Only a deck owner can add an existing account to a deck.
- **An owner re-invites an address that a waitlist invite's deck already waits for**: the deck invite becomes the owner's, with the owner's role, and the waitlist mail no longer carries the deck.
- **A person opens an invite mail while signed in as someone else on that device**: they end up signed in as the invited address, as today.
- **Accounts created by invites before this feature that were never used**: they stay as they are; their pending invites keep working until the existing-account TTL expires them.

## Requirements *(mandatory)*

### Functional Requirements

**No account before registration**

- **FR-001**: Inviting an address with no account to a deck MUST NOT create an account. It MUST create a pending invite addressed to that address, with the role, deck, inviter and expiry.
- **FR-002**: Inviting a waitlist entry MUST NOT create an account.
- **FR-003**: An account MUST be created only when a person completes registration by opening a mail sent to their address (an invite mail, a waitlist invite mail or a sign-in mail), or, with registration open, by opening a sign-in mail.

**One registration**

- **FR-004**: Every door MUST go through the same registration: the address is confirmed by opening one mail; the account and personal deck are created; an invite whose mail or link the person opened is accepted in the same step (a sign-in link accepts none, FR-007); the consent question and landing follow as for any first sign-in.
- **FR-005**: After registration by opening a deck invite mail, a link invite or a waitlist invite mail carrying a deck, the app MUST open on that deck with the 053 welcome. Otherwise (including a sign-in link under FR-007) it opens on the personal deck.
- **FR-006**: Each account MUST record which door it came through (deck invite, link invite, waitlist invite, open sign-in) and who invited or let it in, as today.
- **FR-007**: A person with a waiting deck invite or waitlist invite who asks for a sign-in link from the usual sign-in form MUST get a sign-in link, in any registration mode, instead of being put on the waitlist. Opening it MUST register the account with the newest waiting invite as its door and MUST NOT accept any invite: every deck invite, including the deck a waitlist invite carries, stays pending for the person to accept.
- **FR-008**: When a person registers, their waiting deck invites other than the one they opened MUST become pending invites of the new account, accepted as today. They MUST NOT be accepted without the person's action.
- **FR-009**: There MUST never be more than one account per address, whichever invites are opened in whichever order.

**Deck invites**

- **FR-010**: A deck invite MUST still let an unregistered address in while registration is waitlist-only, without waitlist approval.
- **FR-011**: Inviting an address that already has an account MUST work as today, except that the pending invite MUST expire when it is not accepted within its own TTL, an operator setting separate from the TTL for invites to unregistered addresses.
- **FR-012**: The deck's owners MUST see every pending invite in the invites list as today (the typed address to its inviter only, 051), with its state (waiting, expired), and MUST be able to cancel it or invite again. Nothing derived from an invited address (name, initials, photo) MUST reach anyone but its inviter.
- **FR-013**: A deck invite MUST stop working when it expires (by the TTL that applies to it), is cancelled, is replaced by a re-invite, its deck is deleted, or its inviter can no longer invite (account deleted, or no longer an owner of the deck; for a waitlist invite and the deck it carries, no longer a platform admin). Opening it then MUST create nothing and say why.

**Waitlist invites and cohorts**

- **FR-014**: A platform admin MUST be able to attach a deck and a role to a waitlist invite, for a single entry and for a cohort. The deck MUST be communal (any platform admin may attach any communal deck, member or not), and the role MUST be reader or editor. The deck MUST ride along only to an address with no account that is not a platform admin's; otherwise the invite goes out without the deck and the admin is told why. The deck's owners MUST see it as a pending invite they can cancel.
- **FR-015**: A platform admin MUST be able to invite a cohort: choose a kind, a cohort size and optionally a deck and role, see how many entries will be invited, and confirm. The oldest confirmed entries of that kind are invited.
- **FR-016**: The cohort size MUST be capped by a maximum an operator can change without a code change.
- **FR-017**: Each entry in a cohort MUST be invited and mailed at most once per cohort; an entry invited by a concurrent action MUST NOT be invited again. A failed mail MUST NOT stop the rest of the cohort and MUST leave the entry resendable.
- **FR-018**: Resending a waitlist invite MUST keep its deck and role.
- **FR-019**: When an invited waitlist entry's address registers through any door, the entry MUST be marked as registered, so the waitlist's counts show who actually came in.

**Unchanged**

- **FR-020**: Inviting by username, link invites (052), re-invites, the invite mail's look, who may invite, roles, removing members and the 053 welcome MUST work as today.

### Accountability

Every one of these is a decision about a person's access and leaves a record (constitution VIII), naming people, invites and entries by id or keyed hash, never by address:

- **Deck invite sent** (inviter, deck, role, new or existing account), **re-sent**, **cancelled** and **refused** (with the reason: already a member, personal deck, own address).
- **Deck invite accepted**, with whether it registered the person, and **refused on opening** (expired, replaced, cancelled, deck gone, inviter can no longer invite).
- **Invite expired** without being opened, for deck and waitlist invites.
- **Registration completed**, with the door and who let the person in (extends today's registration record), and **sign-in link sent through a waiting invite** (FR-007).
- **Waitlist invite sent**, with the deck and role when attached, and **refused** (entry not confirmed, removed, deck not communal, role other than reader or editor), and **sent without its deck** (already invited, already a member, account exists, a platform admin's address).
- **Cohort invited**: who, the kind, the requested and actual size, the deck and role, and how many mails failed.
- **Waitlist entry registered** through another door.

The plan names which of these warrant an alert, for example a burst of refusals on opening (stale or forwarded mails) or cohort mail failures.

### Key Entities

- **Pending invite**: an invitation to one deck addressed to an email address, with the role, the inviter and an expiry (from the unregistered-address TTL or the existing-account TTL). It belongs to an account only once that address has one.
- **Waitlist invite**: an invitation to register, given to a confirmed waitlist entry by a platform admin, optionally carrying a deck and role. It has an expiry and can be resent.
- **Cohort**: one admin action that invites a number of the oldest confirmed entries of a kind with the same deck and role.
- **Registration**: the single step that turns a confirmed address into an account with a personal deck, recording the door and who let the person in, and accepting the invite whose mail or link the person opened.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Of the addresses invited after this feature ships, zero that never opened an invite or sign-in mail have an account.
- **SC-002**: An admin lets a cohort of up to the maximum size into a deck in one action, under a minute, instead of one invite per person.
- **SC-003**: A person invited to a deck, by mail or as part of a cohort, goes from opening the mail to reading the deck with no other step than the consent question and the welcome.
- **SC-004**: Every new account names its door and who let it in; zero accounts are created without one.
- **SC-005**: Every invite sent, accepted, expired, cancelled and refused, for deck and waitlist invites and cohorts, leaves a record an operator can count.
- **SC-006**: Of any number of invites to one address opened in any order, exactly one account results.

## Assumptions

- **Deck invites skip waitlist approval** (the open question in the go list, settled in Clarifications): a deck owner vouches for the person, as today (D241) and as link invites do (052).
- **Any platform admin may attach any communal deck to a waitlist invite** (settled in Clarifications): communal decks are the ones the platform lets people into; personal and shared decks stay owner-only. The role is reader or editor, and the deck rides only to an address with no account (settled after analysis, D519).
- **Cohorts pick the oldest confirmed entries of one kind**, as the admin list already sorts them. No hand-picked selection beyond the existing single-entry invite.
- **The cohort maximum defaults to a size the daily mail cap allows** (about 33 new people a day at three mails each, go-list L4 note); the plan sets the number.
- **Opening the invite mail is the address check.** A new person invited by mail gets no second mail; this keeps the mail count per person as today.
- **An invite lives only while its inviter can still invite** (settled after analysis, D518): a deleted account, an inviter no longer an owner of the deck, or an admin no longer a platform admin voids their waiting invites, as 052 already does for link invites.
- **Existing-account invite TTL**: the plan names the setting and its default. Invites already pending when this ships get their expiry counted from the release, not from when they were sent, so none lapse on deploy.
- **Existing data is left alone** (settled in Clarifications): accounts already created by invites stay, with their pending invites working until they expire. No migration deletes accounts.
- **Out of scope**: onboarding beyond the 053 welcome (H8), sign-in without mail (L4; it plugs into the same registration), custom-host registration (H10, Track J), declining an invite, hand-picked cohorts and scheduling cohorts.
- **E2E tier**: smoke for a new person invited by mail who registers by opening it and lands on the deck (sign-in and invites are critical journeys); full for a waitlist cohort with a deck (admin screen, secondary path). The plan confirms it.
