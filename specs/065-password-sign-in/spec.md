# Feature Specification: Password sign-in

**Feature Branch**: `065-password-sign-in`

**Created**: 2026-12-22

**Status**: Draft

**Input**: `community-go-list.md` L4 part 2: "Sign-in without magic links, part 2: passwords". Registration and sign-in with a password, the address confirmed before the account works, reset by mail, limits against guessing, sessions ended when the password changes, a decision event for every refusal.

**Roadmap**: Stage 4 of `community-go-list.md`, row "L4 part 2". Part 1 is Google sign-in (`specs/058-google-sign-in`). This feature completes L4.

## Background

Today a member signs in with a link sent by mail, or with Google where it is configured. Both work, but the mail link means leaving the app for the mailbox on every new device, and some people have no Google account or do not want to use it. A password is the third way in, for anyone who wants one.

What stays true:

- **The mail link stays, for everyone, and stays the default form.** It is the way back in for a person who forgot the password, the first step of setting one, and the only method that needs nothing remembered. Nobody is asked or forced to set a password.
- **An address is always proven by mail before it is trusted.** A password is set only from a link opened in that mailbox, so nobody can create an account, or a password, for an address they do not control.
- **The registration gate is unchanged.** Where the service runs a waitlist, asking for a password with an unknown address joins the waitlist exactly like asking for a sign-in link does.
- **A password is one per person, and it is not a second account.** Mail link, Google and password all open the same account.

## Clarifications

### Session 2026-12-22

- Q: Does the mail link go away for people who have a password or Google? → A: No. It stays available to everyone and is still the first form on the sign-in page. Reset needs it in any case, so removing it would save nothing and lock people out (assumed; the go list only asks that existing members keep it until they set a method).
- Q: Are signing up with a password, setting a first password and resetting a forgotten one different flows? → A: No, one flow: ask for a link by mail, open it, choose a password. The go list says reset "is a magic link that lands on set password"; the other two need exactly the same proof (assumed).
- Q: The go list's H12 says a stranger who accepts a link invite may need "no mail at all" with L4, while L4 says the address is confirmed before the account works. Which holds? → A: L4. A new person choosing a password gets one confirmation mail. "No mail at all" holds for Google only (assumed).
- Q: "Username and password": is a username required to sign up? → A: No. The account is known by its address. A new person is offered a username right after choosing the password and may skip it; once a member has a username, it works in the sign-in form in place of the address (assumed; the profile already makes usernames optional).
- Q: What does "lockout" mean here? → A: Password attempts for one address or username pause for the rest of the hour after a fixed number of tries. The account itself is never locked: the mail link and Google keep working, so nobody can lock a member out by guessing (assumed).
- Q: What makes a password acceptable? → A: Length only, 12 to 128 characters. No required digits or symbols, no strength meter (assumed; the current public guidance on passwords favours length over composition).
- Q: Which sessions end when a password is set? → A: All of the person's sessions on every device and every deck domain; the device that set it is signed in fresh. This holds for a first password as well as a changed one, so there is one rule (assumed).
- Q: Does password sign-in work on a deck's own domain? → A: Not in this feature. As with Google, it is offered on the main address only; a deck's own domain keeps the mail link (assumed).
- Q: Can a member change the password by typing the old one, or remove it? → A: No. Changing it is the same mailed link, started from Settings. Removing one is not offered; a member who no longer wants it simply uses another method (assumed).
- Q: Do members get a "your password was changed" mail? → A: No. A password can only change through a link mailed to the same address moments earlier, so that mail is the notice (assumed).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in with a password (Priority: P1)

Avi already has a password. On a new laptop he opens the sign-in page, chooses "Use a password", types his address (or his username) and password, and is in his decks without opening his mail.

**Why this priority**: This is the reason for the feature. Everything else exists to make it possible and safe.

**Independent Test**: With an account that has a password, sign in from a clean browser by address and by username; try a wrong password, an unknown address and an account without a password, and see the same answer each time.

**Acceptance Scenarios**:

1. **Given** Avi has a password, **When** he signs in with his address and that password, **Then** he is signed in and lands where he was heading before the sign-in page.
2. **Given** Avi has the username `avi-reads`, **When** he signs in with it in any letter case and his password, **Then** he is signed in.
3. **Given** a wrong password, an address with no account, an account with no password, or a closed account, **When** someone tries to sign in, **Then** every case gives the same message and takes about the same time, and the message points to the mail link and to setting a new password.
4. **Given** the number of tries allowed for one address in an hour has been used, **When** another try comes, right password or not, **Then** it is refused with a message that says to wait or use the mail link, and the same happens for an address with no account.
5. **Given** password tries for Avi's address are paused, **When** Avi asks for a mail link or uses Google, **Then** he gets in as usual.
6. **Given** Avi opened a link invite and is asked to sign in, **When** he signs in with his password there, **Then** he returns to the same invite, signed in, and can accept it.
7. **Given** Avi is on a deck's own domain, **When** he opens its sign-in page, **Then** no password option is shown.

---

### User Story 2 - Join with a password (Priority: P1)

Noa is new. She chooses "Use a password", then asks for the link that lets her set one, and types her address. She opens the mail, chooses a password, optionally picks a username, and is in.

**Why this priority**: Without a way to set the first password, story 1 has nobody to serve. It is also the promise of L4: registration without depending on a mail link at every visit.

**Independent Test**: With open registration, start with an unknown address, follow the mail, set a password, sign out, and sign in with the password.

**Acceptance Scenarios**:

1. **Given** registration is open and Noa's address is unknown, **When** she asks for a password link and opens it, **Then** the page shows the address it is for and asks for a password; no account exists until she submits.
2. **Given** the page from the mail, **When** she submits an acceptable password, **Then** her account is created exactly as a sign-in link would create it, she is signed in, and she is offered a username, which she may skip.
3. **Given** registration is by waitlist and Noa has no invitation, **When** she asks for a password link, **Then** she sees the same answer as everyone, and joins the waitlist as she would by asking for a sign-in link.
4. **Given** Noa was invited to a deck by mail, or came through a link invite, **When** she uses a password link instead of a sign-in link, **Then** the invitation is handled exactly as it is with a sign-in link.
5. **Given** a password of 11 characters or 129, **When** she submits it, **Then** she is told the allowed length, and the link still works for another try.
6. **Given** a mail program opens the link by itself to scan it, **When** Noa opens it later, **Then** it still works.
7. **Given** the link is older than its lifetime, was already used, or belongs to an account closed since, **When** she submits, **Then** she is told the link no longer works and how to get a new one, and nothing is changed.

---

### User Story 3 - Set or reset a password as a member (Priority: P2)

Yael signs in by mail link and wants a password, or had one and forgot it. She starts from the sign-in page or from Settings, opens the mail and chooses one. Her other devices are signed out.

**Why this priority**: Existing members get the choice, and a forgotten or leaked password has a way out. The machinery is story 2's.

**Independent Test**: Sign in on two devices, set a new password from one of them, and see the other signed out and the old password refused.

**Acceptance Scenarios**:

1. **Given** Yael is signed in, **When** she presses the password button in Settings, **Then** a link goes to her own address and the page says so; the page does not say whether she already has a password.
2. **Given** she opened that link and chose a new password, **When** she submits, **Then** the old password stops working at once, every other session of hers ends, and this device is signed in.
3. **Given** Yael forgot her password and is signed out, **When** she asks for a password link from the sign-in page, **Then** she gets the same mail and the same result.
4. **Given** someone else asks for a password link for Yael's address, **When** the mail arrives and she ignores it, **Then** nothing changes and the link expires.
5. **Given** someone holds an open session of Yael's but not her mailbox, **When** they try to set a password, **Then** they cannot.
6. **Given** a password link, **When** it is used as an ordinary sign-in link, or an ordinary sign-in link is used to set a password, **Then** it is refused and nothing changes.

---

### Edge Cases

- The person's account was closed between asking for the link and using it: refused like an expired link, and nothing is stored.
- Two tabs submit the same link: exactly one wins; the other is told the link no longer works.
- The person asked for two password links: both work until one is used, then the other no longer does.
- The page is submitted with an address that is not the one the link was sent to: refused, and the link is not used up.
- A password with spaces at either end, with emoji or with accented letters typed on a different keyboard: accepted as typed, and the same characters typed on another device match.
- A username contains no `@`, so one field can tell an address from a username.
- The member changes her username: the old one stops working for sign-in at once; the password is unchanged.
- The member's address cannot change today, so nothing here handles it.
- Someone asks for password links repeatedly for one address: the limits of the sign-in link apply, counted together, so it cannot be used to send more mail.
- Two different password links for one address are submitted at the same moment: one wins, the other is told the link no longer works.
- Another member's decks are still kept on the device when someone signs in or sets a password there: they are cleared first.
- The person's browser is offline: the form says it cannot reach the service, as today.
- The account is erased after closing: the password record goes with it.
- A member's download of their own data says that a password was set and when, never the password or anything derived from it.

## Requirements *(mandatory)*

### Functional Requirements

**Setting a password**

- **FR-001**: Anyone MUST be able to ask, from the sign-in page, for a mailed link that lets them set a password. Asking MUST follow the rules of asking for a sign-in link: same limits counted together, same registration gate, same treatment of closed accounts, and the same answer whatever the address is.
- **FR-002**: A password MUST be stored only together with the use of an unexpired, unused password link sent to that person's address. An open session alone MUST NOT be enough.
- **FR-003**: Opening the link MUST change nothing and use nothing up; only submitting the page does.
- **FR-004**: The page MUST show the address the password is for, and the link's address MUST match the submitted one. The address and the link's secret MUST NOT appear in the service's access records.
- **FR-005**: A password MUST be 12 to 128 characters long. No other rule applies. It MUST be used exactly as typed, except that different encodings of the same characters count as equal. A password that breaks the rule MUST NOT use up the link.
- **FR-006**: When the person is new, using the link MUST register them exactly as a sign-in link sent in the same situation would, including waiting invitations and link invites.
- **FR-007**: After setting a password, a newly registered person MUST be offered a username, under the existing username rules, and MUST be able to skip it.
- **FR-008**: Setting a password MUST replace any earlier one, end every session of the person, void any other unused password link and any pass from the main address to a deck's domain issued earlier, and open a new session on the device that set it, as one all-or-nothing change. A sign-in with the old password that is still in progress MUST NOT survive it.
- **FR-009**: A password link and a sign-in link MUST NOT be usable in each other's place, and the attempt MUST NOT use the link up.
- **FR-010**: A signed-in member MUST be able to start the same flow for their own address from Settings.

**Signing in with a password**

- **FR-011**: A person MUST be able to sign in with their address or their current username, in any letter case, and their password. The result MUST be the same session a mail link gives on the main address.
- **FR-012**: An unknown address or username, an account without a password, a closed account and a wrong password MUST give the same answer, and MUST do the same amount of password checking, so neither message nor time tells which it was.
- **FR-013**: Tries MUST be limited per network address, and per typed address or username, whether or not it belongs to anyone. The second limit is 10 tries an hour. Reaching a limit MUST be told to the person with the alternatives, and MUST NOT affect the mail link or Google.
- **FR-014**: Limits MUST be checked before any password checking work is done.
- **FR-015**: After signing in, the person MUST land where they were heading, under the same safety rules as today, or back on the link invite they came from. Nothing kept on the device for a member who used it before MUST be shown to them.

**Protection of the password**

- **FR-016**: Only a slow, salted, one-way form of the password MUST be stored. The password MUST NOT appear in logs, decision events, error answers, analytics, or anything the app keeps on the device.
- **FR-017**: Setting and using a password MUST be possible only from the app's own pages on the main address; another site MUST NOT be able to sign a visitor in or set a password on their behalf.
- **FR-018**: The password record MUST be erased with the account, and MUST be covered by the personal-data inventory and the member's data download as described under Edge Cases.

**Interface**

- **FR-019**: The mail link form MUST stay the first form on the sign-in page and MUST look and behave as it does today. The password form is one press away, on the main address only.
- **FR-020**: Forms MUST work with password managers: the address or username and the password are recognisable, and a new password can be generated and saved for the right address.
- **FR-021**: The sign-in form inside a Hebrew link invite MUST be fully in Hebrew. The page that sets the password belongs to no deck and is in English.
- **FR-022**: Password sign-in is part of the service, always on, and needs no configuration.

### Accountability

Every outcome below is a named, countable decision, recorded without the address, the username or the password; only ids or keyed hashes.

- Password link asked for (sent, refused by a limit, sent to the waitlist, dropped for a closed account), told apart from an ordinary sign-in link.
- Password set for the first time or replaced, with the number of sessions ended; or refused, with the reason.
- Password sign-in accepted; or refused, with the true reason, which the person never sees.
- A rise in refused tries reaches the operator.

### Key Entities

- **Password credential**: at most one per person; the protected form of the password, when it was first set and when it was last changed. Goes away with the account.
- **Password link**: a sign-in link marked as meant for setting a password. Same lifetime and single use.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A member with a password gets from the sign-in page to their decks in under 15 seconds, without leaving the app.
- **SC-002**: A new person goes from asking for the link to being signed in with a password in under 2 minutes, with exactly one mail.
- **SC-003**: For an unknown address, an account without a password, a closed account and a wrong password, the visible answers are identical, and the same single password check runs in every case.
- **SC-004**: No more than 10 tries an hour reach the password check for any one address or username, and a member whose tries are paused still signs in by mail link at the first attempt.
- **SC-005**: Within one minute of a password being set, no earlier session of that person works on any device.
- **SC-006**: A search of all logs, events and stored data after the automated test runs finds no password in readable form.
- **SC-007**: All existing sign-in tests by mail link, Google and invitation pass unchanged.
- **SC-008**: Every refusal in the Accountability list is visible to the operator with its reason.

## Assumptions

- The person can read mail at the address. Someone who lost the mailbox and the password has no self-service way back, as today.
- The limits on asking for links are the existing ones; the limit on tries per address is fixed in code, because it protects the member and nobody needs to tune it per environment.
- One person trying both their address and their username gets two budgets of tries. Joining the two would tell an outsider that they belong together, so the small gain for a guesser is accepted.
- Personal ingest tokens (used by the phone share shortcut) are not sessions and keep working when a password changes, as they do on "sign out everywhere".
- E2E tier: **smoke** for joining and signing in with a password, both critical journeys; **full** for reset, username sign-in, refusals and link invites.
- **Out of scope**: two-step verification, passkeys, checking passwords against known leaks, strength meters, changing the password by typing the old one, removing a password, showing which methods an account has, password sign-in on a deck's own domain, changing the account's address.
