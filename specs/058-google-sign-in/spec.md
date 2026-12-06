# Feature Specification: Sign in with Google

**Feature Branch**: `058-google-sign-in`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "L4 part 1 from community-go-list.md — Sign-in without magic links, part 1: Google. People register and sign in with a Google account, in place of opening a mail each time. Ships first because it stores no passwords and sends no mail; passwords are part 2 and a separate spec. Needed for stage 4 (waitlist cohort), where mail volume is the limit."

Roadmap: the first communal deck launch, stage 4 (waitlist cohort), item 4: [`community-go-list.md`](../../community-go-list.md) L4 part 1. Plugs into the one registration of [`055-one-registration-flow`](../055-one-registration-flow/spec.md) (the doors, and who let each person in) and the link invites of [`052-invite-by-link`](../052-invite-by-link/spec.md). Passwords (L4 part 2) and custom hosts (H10, Track J) are separate features.

## Background

Today the only way in is a mail: a sign-in link, an invite mail or a waitlist invite mail. Opening that mail is the address check, and it creates the account for a new person. Sessions last 90 days, so a returning member rarely needs a new link, but the first sign-in on each new device does, and every new person costs about three mails against the daily cap (waitlist confirm, invite, first sign-in). A cohort of 40 uses most of a day.

What stays true:

- **Registration is one flow** (055): an account is created only when a person proves an address, gets one personal deck and records the door they came through (deck invite, link invite, waitlist invite, open sign-in) and who let them in.
- **The gate holds** (`REGISTRATION_MODE`): with the waitlist on, an unknown address with no invite joins the waitlist instead of getting an account. A waiting invite lets an address in without approval.
- **One account per address**, and an invite is never accepted by a sign-in alone (055 FR-007).
- **Sign-in surfaces without a deck stay in English** (the sign-in page, the consent question after it).

Google changes only how the address is proven: Google vouches for it, so no mail is needed. Nothing else about who may come in, where they land or what they may do changes.

## Clarifications

### Session 2026-12-04

- Q: When someone invited to a deck by address signs in with Google using a different address, should that sign-in accept the invite? → A: No, never. The invited address stays vouched for, the person gets their own account, and the invite is accepted only through its mail (FR-010).
- Q: Should the mail sign-in link stay available for every person permanently, after they have used Google? → A: Yes, for everyone (FR-005).
- Q: Should a waitlist entry made through Google count as confirmed with no confirm mail? → A: Yes; Google has proven the address (FR-009).
- Q: Should this feature include a way to unlink Google? → A: No, deferred to passwords (part 2); account deletion removes the link.
- Q (plan review): Should a stranger who uses Google from a link invite be registered and joined at once, as the mail does? → A: Yes. Registering without joining would let one single-use link register many people before one joined (a waitlist bypass) (FR-011).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A member signs in with Google, with no mail (Priority: P1)

Avi already has an account made through a mail link, and his Google account uses the same address. On a new phone he opens the sign-in page, taps "Continue with Google", chooses his account and lands in the app as himself, in his usual place. No mail was sent and nothing was waiting in an inbox.

**Why this priority**: this is the everyday win for returning members and takes load off the mail cap. It is also the smallest slice that proves Google can sign someone in.

**Independent Test**: with an existing account, sign in through Google using the same address. The session is that account's, no mail is sent, and signing in again with Google or with a mail link reaches the same account.

**Acceptance Scenarios**:

1. **Given** a person with an account and a Google account with the same verified address, **When** they choose "Continue with Google" and approve, **Then** they are signed in to that account and land where a sign-in lands today (the consent question first when it is still unanswered).
2. **Given** a person who signed in with Google once, **When** they sign in with a mail link later, or with Google again, **Then** both reach the same account; there is never a second account.
3. **Given** a person signed in as someone else on that device, **When** they sign in with Google, **Then** they end up signed in as the Google account's person, as with a sign-in link.
4. **Given** a Google account whose address Google has not verified, **When** it is used to sign in, **Then** nobody is signed in, no account is created or changed, and the person is told they can use a mail link instead.

---

### User Story 2 - A new person registers with Google (Priority: P1)

Noa has no account. Registration is open for her (an invite is waiting for her address, or the operator opened registration). She taps "Continue with Google", approves, and has an account and a personal deck, with the door recorded as it would have been had she opened a mail. She answers the consent question and lands where that door lands: the personal deck, or the deck of the invite she came from.

**Why this priority**: it removes the sign-up mail, which is the point of stage 4's cohort, without opening any new way past the gate.

**Independent Test**: with registration open, register through Google with a fresh address: one account, one personal deck, the door `open_sign_in`, and no mail. With a deck invite waiting for that address, register through Google: the door is the invite, the deck invite stays pending, nothing was accepted.

**Acceptance Scenarios**:

1. **Given** registration is open and an address with no account and no waiting invite, **When** the person continues with Google, **Then** one account and one personal deck are created, the door is open sign-in, and they land on the personal deck.
2. **Given** an address with a waiting deck invite, link invite or waitlist invite, **When** the person continues with Google, **Then** the account is created in any registration mode with the newest waiting invite as its door, no invite is accepted, the deck invites wait as pending invites for them to accept, and they land on the personal deck (as a sign-in link does, 055 FR-007).
3. **Given** a waiting waitlist invite, **When** the person registers with Google, **Then** the waitlist entry is marked as registered, as for any other door.
4. **Given** any of these, **When** the registration completes, **Then** the person was never mailed, and the registration record names the door, who let them in and that Google proved the address.

---

### User Story 3 - The waitlist still guards the door (Priority: P1)

Registration is waitlist-only. Yael has no account and no invite. She continues with Google, approves, and is told she is on the waitlist. No account exists for her.

**Why this priority**: Google must never be a way around the waitlist (PLAN: MCP's `/connect` made the same promise for its sign-in).

**Independent Test**: in waitlist mode, continue with Google with an address that has no account and no waiting invite. The answer is the waitlist; no account, session or personal deck exists; the waitlist entry exists once, however many times it is repeated.

**Acceptance Scenarios**:

1. **Given** waitlist-only registration and an address with no account and no waiting invite, **When** the person continues with Google, **Then** they join the waitlist (once; repeating changes nothing) and see the waitlist answer, with no account created and nobody signed in.
2. **Given** the address was already on the waitlist, **When** they continue with Google, **Then** the answer is the same and the entry's state is unchanged, except that an entry still waiting for its confirm mail counts as confirmed, because Google has proven the address.
3. **Given** waitlist-only registration, **When** the address has an account, **Then** Google signs them in as in story 1.

---

### User Story 4 - Invites and Google meet cleanly (Priority: P2)

A curator shared an invite link for the community deck. Dov, with no account, opens it and sees the deck's name and the role. He chooses "Continue with Google" instead of typing an address, and is registered and joined to the deck in the same step, as the mail does today. A different person, Rina, was invited by address to the same deck and opens her invite mail as today; Google is not involved. A third person, Shai, was invited by address, but signs in with Google using another address; he gets an account for that address, and the invite to his other address stays untouched.

**Why this priority**: the cohort mostly arrives through invites, so Google has to fit the doors; but the P1 stories already work without it.

**Independent Test**: open a waiting link invite as a stranger and continue with Google: the person is registered and a member of the deck. Open the same single-use link as a second stranger: the link admits nobody. Invite a second address by mail and sign in with Google using a different address: the invite is not accepted and the invited address gets no account.

**Acceptance Scenarios**:

1. **Given** a waiting link invite and a person with no account, **When** they continue with Google from the invite page, **Then** they are registered (door: link invite, who: the link's creator) and joined to the deck in the same step, under the checks that apply to any joiner (still waiting, creator still an owner, deck still live). A link that has been used, revoked or whose creator can no longer invite lets nobody in: the person is treated as an address with no invite, so the gate decides.
2. **Given** a deck invite addressed to one address and a person signing in with Google using a different address, **When** they finish, **Then** the invite stays addressed to its address, is not accepted, and creates no account for it; the person has an account for their own Google address under the rules above.
3. **Given** a deck invite mail, **When** the person opens it as today, **Then** it registers and accepts as today; the mail stays the only way an address invite is accepted by registering.
4. **Given** a person with an account, **When** they open a link invite and continue with Google, **Then** they sign in and return to the invite page to join.
5. **Given** any page that sends a signed-out person to the sign-in page with a place to return to (for example, MCP's connect step once Phase 13 builds it), **When** the person continues with Google, **Then** they pass through the same gate and return to that place.

---

### User Story 5 - Google is optional, and failing cleanly (Priority: P2)

The operator may not have set up Google, and a person may cancel or have a problem at Google. Neither leaves anyone stuck or half-registered.

**Why this priority**: sign-in is critical, so the failure paths and the "off" state need defined behaviour before launch.

**Independent Test**: with Google unset, the sign-in page shows no Google button and the Google routes refuse. With it set, cancel at Google, replay a stale return and take too long: each ends on the sign-in page with a plain message and the mail option, and nothing is created.

**Acceptance Scenarios**:

1. **Given** Google is not configured, **When** anyone opens a sign-in surface, **Then** no Google option is shown and sign-in by mail works as today.
2. **Given** the person cancels or denies at Google, **When** they return, **Then** they land on the sign-in page with a short message and the mail option; nothing was created or changed.
3. **Given** a return from Google that is stale, replayed, forged or from another browser than the one that started it, **When** it arrives, **Then** it is refused, nothing is created or changed, and the person is told to start again.
4. **Given** repeated attempts from one place in a short time, **When** the limit is reached, **Then** further attempts are refused with a plain message, as other sign-in limits are.
5. **Given** the person chose Google but Google is unreachable, **When** they return, **Then** they see the same message and can use a mail link.

---

### Edge Cases

- **A Google address that differs only in capitalisation** from an account's address is the same address.
- **Two Gobbit accounts for one address** cannot exist, whichever mix of mail and Google is used (055 FR-009).
- **An account that already has a Google identity is never linked to a second Google account by address** (for example, a company address reassigned to someone new): the newcomer is refused with the plain failure message and nothing changes; the original person still signs in by their Google account or a mail link.
- **A person changes their Google address**: they are still recognised as the same person by their Google identity, not by the new address; if the new address belongs to another Gobbit account, they are not signed in to that one by it.
- **An address whose account was deleted** registers as a new person under the rules above (no memory of the old account).
- **A Google address that is on the waitlist as removed or refused**: the waitlist's existing rules decide; Google adds no way around them.
- **A platform admin signs in with Google**: same account, same permissions; admin status is by account, not by method.
- **Sign-in with Google on a custom deck host**: out of scope (Track J); a host other than the main one shows no Google option and sign-in there is unchanged.
- **A Google sign-in and a mail link opened at the same time**: both succeed and both reach the one account.
- **Google lets the person pick an account, and they pick one they did not mean**: they get an account or the waitlist for that address under the same rules; nothing links the two.
- **An invite or link is no longer valid when the person returns from Google**: the person is signed in or registered per the rules (the gate does not depend on the invite) and the invite page says why it cannot be used.

## Requirements *(mandatory)*

### Functional Requirements

**Signing in**

- **FR-001**: The sign-in page, and the invite page of a link invite MUST offer "Continue with Google" next to the mail sign-in whenever Google is configured, and MUST NOT offer it otherwise.
- **FR-002**: A person MUST be able to sign in to an existing account with Google when Google reports the address as verified and it equals the account's address. The result MUST be a session equal to a sign-in link's (same lifetime, same landing, same consent step), and no mail MUST be sent.
- **FR-003**: A person who has signed in with Google MUST keep reaching the same account by Google after changing their Google address, and by mail link at their account address; a Google address change MUST NOT sign them in to a different account, nor create a second account.
- **FR-004**: A Google account whose address Google has not verified MUST NOT sign anyone in, create an account or change one.
- **FR-005**: Sign-in by mail link MUST remain available to everyone, unchanged, whatever method they used before.

**Registering**

- **FR-006**: Google MUST register a new person through the same registration as every door (055 FR-004): one account, one personal deck, the door and who let them in recorded, the consent question and landing as for any first sign-in, and the registration record MUST show that Google proved the address.
- **FR-007**: The registration gate MUST apply to Google exactly as to the mail: with waitlist-only registration, an address with no account and no waiting invite MUST join the waitlist (once, with no enumeration) and MUST NOT get an account or a session; a waiting invite MUST let the address in without approval; with registration open, an address with no invite registers as open sign-in.
- **FR-008**: A person who registers or signs in with Google while invites wait for their address MUST be treated as with a sign-in link (055 FR-007, FR-008): the newest waiting invite is the door, no invite is accepted, and every deck invite waits as a pending invite for them to accept.
- **FR-009**: A waitlist entry for a Google-proven address MUST count as confirmed without a confirm mail, and an invited entry whose address registers through Google MUST be marked as registered (055 FR-019).
- **FR-010**: Google MUST NOT accept an address invite: a deck invite is accepted only by opening its mail (055 FR-004), by the person's own action once pending, or, for a link invite, by joining on its page. A Google address that differs from an invited address MUST NOT accept, change or consume that invite, and MUST NOT create an account for the invited address.
- **FR-011**: Link invites MUST work for a person who uses Google. A person with no account is registered and joined in one step, and only if the link still waits (creator still an owner, deck still live), so one single-use link admits at most one person, as for the mail (052, D472). A person with an account signs in and returns to the link's page to join.

**What Google tells us, and what we keep**

- **FR-012**: Gobbit MUST use from Google only the verified address and the stable identity needed to recognise the person again. It MUST NOT copy a name, photo or other profile data from Google into the person's profile (046); the person fills their profile themselves.
- **FR-013**: Gobbit MUST NOT receive or keep the person's Google credentials, and MUST NOT act on their Google account after sign-in; Google MUST NOT be able to sign the person in again without them.

**Failure and abuse**

- **FR-014**: A cancelled, denied, failed, stale, replayed, forged or other-browser return from Google MUST end on the sign-in page with a short message and the mail option, with nothing created or changed.
- **FR-015**: Attempts to start and to finish a Google sign-in MUST be rate-limited per place and refused with a plain message past the limit, and refusals MUST be recorded.
- **FR-016**: Google MUST be off unless the operator has configured it; the operator MUST be able to turn it off without a code change.
- **FR-017**: Google sign-in MUST work only on the main host; other hosts MUST show no Google option. Until custom deck hosts exist (Track J) there is no other host, so this holds trivially and has no test; J5 must keep it and add the test there.

**Unchanged**

- **FR-018**: Mail sign-in, invites by address, username and link, the waitlist, sessions (90 days), who may invite, roles, and the 053 welcome and 057 note MUST work as today; sign-in surfaces without a deck stay in English.

### Accountability

Every one of these is a decision about a person's access and leaves a record (constitution VIII), naming people by id or keyed hash, never by address:

- **Google sign-in started** (surface: sign-in page, invite page, connect) and **refused** (rate limit, off).
- **Google sign-in finished**: **signed in** (existing account, identity linked now or already), **registered** (door, who let them in), **waitlisted**, or **refused** with the reason (unverified address, cancelled, denied, stale or replayed return, other browser, provider error).
- **Identity linked** to an account, **identity mismatch** (a known identity returning with an address that now belongs to another account; signed in by identity, not by address) and **identity conflict** (an address match refused because that account already has a Google identity).
- **Invites left alone**: a Google registration or sign-in never accepts a waiting invite (FR-008, FR-010); the existing invite-conversion records show which became pending.
- **Waitlist entry confirmed by Google** (FR-009) and **registered through Google**.

The plan names which warrant an alert, for example a burst of refusals by reason (a forged or replayed return is a probe) or a sudden fall in finished sign-ins (Google failing for everyone).

### Key Entities

- **Google identity**: the stable identifier Google gives a person, linked to exactly one Gobbit account, with when it was linked. It is how a returning person is recognised after changing their Google address.
- **Sign-in attempt**: one trip to Google and back, started in one browser, valid for a short time and one return. It carries where to go next (the app, an invite page, the connect step).
- **Registration** (055): unchanged, now also recording the method that proved the address (mail or Google).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new person with a link invite goes from the invite page to reading the deck in two steps beyond the consent question (choose Google, approve), and receives no mail.
- **SC-002**: An existing member signs in on a new device in under 15 seconds with no mail.
- **SC-003**: Of people who register with Google, zero receive a sign-in or confirm mail.
- **SC-004**: With waitlist-only registration, zero accounts exist for addresses that came through Google with no invite and no account.
- **SC-005**: Of any mix of mail and Google sign-ins for one address, in any order, exactly one account results.
- **SC-006**: Zero invites are accepted by a Google sign-in alone, measured across all Google registrations and sign-ins.
- **SC-007**: Every Google start, finish and refusal leaves a record an operator can count, and the share of finished among started is visible to the operator.
- **SC-008**: With Google off, the sign-in page and all its flows behave exactly as before this feature.

## Assumptions

- **Google first, passwords later** (decided Nov 16, go list L4): this feature adds only Google; passwords are part 2. Nothing here blocks or assumes them.
- **Mail stays for everyone** (go list open decision, settled in Clarifications): the mail sign-in link remains for every person for good, not only until they set a method. It is the fallback if Google is unavailable and the only way to accept an address invite by registering. Revisit when passwords land.
- **A verified address links an existing account** (default): when Google reports an address as verified and an account has it, signing in with Google reaches that account and links the Google identity to it. This is the same trust as opening a mail, which also proves only control of the address.
- **A different Google address never accepts an address invite** (go list open decision, settled in Clarifications): the invited address is the one that was vouched for; the person's other address gets its own account under the gate. The invite mail remains the way to accept it. The plan may add a clear message on the invite page; it adds no way to accept.
- **Link invites are not address-bound** (052), so any Google address may use one.
- **Google proves the address, so no confirm mail** (settled in Clarifications): a waitlist entry made through Google counts as confirmed (FR-009), because the double opt-in exists to prove control of the address.
- **No profile data from Google** (FR-012, D417–D429): names, photos and locations are the person's to enter.
- **No disconnect screen** (settled in Clarifications): the person cannot unlink Google in this feature. Mail sign-in always works, so nothing is lost; unlinking arrives with passwords (part 2) if wanted. Account deletion (E7b) removes the identity with the account.
- **Custom host and MCP**: main host only (FR-017). MCP's connect step does not exist yet; when it does it sends signed-out people to the sign-in page with a return path, and so gets Google with no further work (PLAN Phase 13).
- **Privacy notice**: E7a's notice names Google as the provider used for sign-in; Google sign-in is not turned on in production until it does, and the plan lists the wording needed.
- **Operator setup**: Google needs a client registered by the operator for production and the test host, set through environment settings; the plan names them and adds a CHANGELOG entry (**Action required** when turned on).
- **E2E tier**: smoke for signing in and registering through Google (a critical journey, with a stand-in for Google's own screen, which is outside Gobbit and cannot run in the throwaway stack); full for the failure and invite cases. The plan confirms it.
- **Out of scope**: passwords (L4 part 2), unlinking Google, other providers (Apple, Microsoft), importing profile data, sign-in on custom hosts (J5/H10), and the share paths (they use ingest tokens).
