# Feature Specification: Second step at sign-in

**Feature Branch**: `072-second-factor`

**Created**: 2026-12-31

**Status**: Draft

**Input**: User description: "need to design second factor (auth app & passkey) capability and enforce it on maintainer level & above"

**Roadmap**: Not on `PLAN.md` as its own item. It answers part of the open question in Phase 18, whether platform administration needs a stronger sign-in than a mailed link. It builds on `specs/058-google-sign-in` and `specs/065-password-sign-in`.

## Background

Today one thing is enough to be someone on Gobbit: a mailed link, a Google account or a password. Whoever gets into a maintainer's mailbox can publish cards, read private categories and delete cards; with an owner's mailbox they can also invite and remove people and delete the deck.

This feature adds a second step after sign-in: a code from an authenticator app, or a passkey (fingerprint, face, screen lock or security key). Anyone may turn it on. People who run shared decks must.

What stays true:

- **The ways to sign in do not change.** Mail link, Google and password all work as before. The second step comes after them and replaces none of them.
- **Reading and contributing never require it.** A reader or editor who does not want a second step never has to set one up.
- **Personal decks are not affected.** Nobody else is in them, so nobody else is put at risk.
- **Nobody is thrown out.** A maintainer or owner without a second step keeps the deck and the role; until the second step is set up they can do what an editor can.
- **One account, one second step.** It covers every deck the person is in, whichever device they use.

Words used here: the **second step** is the check itself; a **method** is an authenticator app or a passkey; **recovery codes** are one-time codes for a lost device; a deck is **shared** when it is a shared or communal deck, not a personal one; **deck tools** are what maintainers and owners can do and editors cannot.

## Clarifications

### Session 2026-12-31

- Q: Which people does "maintainer level and above" cover? → A: Maintainers and owners of shared and communal decks, everyone who owns a deck through the account that owns it, and platform administrators. Not owners of personal decks (assumed).
- Q: What happens to a maintainer or owner who has not set up a second step? → A: They keep the role but have an editor's abilities in that deck until they set one up, with a notice that says so. Blocking them from the whole app would punish reading; only asking would not be enforcement (assumed).
- Q: When a person has a method, when is it asked for? → A: At every new sign-in, whatever their role, before anything of the account is shown, unless they chose to have this device remembered. Not again during that session, except to change the second step itself and, when it was passed too long ago (four hours, unless the server sets another time), for a sensitive change (assumed).
- Q: Can readers and editors turn it on? → A: Yes, it is offered to everyone and required only of the roles above (assumed).
- Q: Is there a grace period when this ships? → A: No. The rule applies from the first deploy. Nothing is lost while waiting, setting up takes about two minutes, and a grace period would need a setting and a date that someone must remember to remove (assumed).
- Q: Can a deck owner turn the rule off for a deck? → A: No. One rule for all shared decks (assumed).
- Q: Can a person have both an app and passkeys? → A: Yes: one authenticator app and up to ten passkeys. Any one of them is enough (assumed).
- Q: What if every method is lost? → A: Ten one-time recovery codes are given at the first setup. If those are lost too, a platform administrator can reset the person's second step after checking who they are, outside the app (assumed).
- Q: Can a deck owner reset a member's second step? → A: No. It belongs to the account, not to the deck, and the account may be in other decks (assumed).
- Q: Can someone turn the second step off? → A: Yes, by removing the last method. A maintainer or owner then has an editor's abilities again (assumed).
- Q: Does a passkey replace the first step? → A: Not in this feature (assumed).
- Q: What about things a maintainer sends in without signing in, such as the iPhone Shortcut or mail? → A: Direct publishing keeps working only for a sharer who has a second step, and only through a Shortcut or mail address made after passing it. Otherwise the share waits for review like an editor's (assumed).
- Q: Does it work on a deck's own domain? → A: The app code and recovery codes do. A passkey belongs to the main address, so a person who has only passkeys is sent there to continue (assumed).
- Q: Which abilities remain for a lowered owner outside the deck tools? → A: Exactly an editor's, with no exceptions list. Leaving a deck and changing one's own settings are not deck tools and stay (assumed).
- Q: Does the notice tell other members that a maintainer has no second step? → A: No. Only the person sees it; the members list shows the stored role (assumed).
- Q: Does a lowered maintainer still get mails and notices meant for maintainers? → A: Only about cards an editor may see. A notice shows the title of a card, so one about a private category would tell them what the deck hides (assumed).
- Q: Is a recovery code a method? Does having only recovery codes count? → A: No. Codes exist only beside a method and are deleted with the last one (assumed).
- Q: How long is a confirmed session good for? → A: As long as the session itself. Sessions already end by themselves after a time without use, and signing out everywhere ends them all (assumed). Sensitive changes need a more recent one, see below.
- Q: Can a device be remembered, so that the second step is not asked for there at each sign-in? → A: Yes, for 14 days (decided by the maintainer).
- Q: Is a device remembered by itself? → A: No. The person ticks it each time, and it is off by default, because the device may be shared (assumed).
- Q: When do the 14 days start? → A: When the second step is passed. Signing in on a remembered device does not extend them (assumed).
- Q: Does remembering end a session after 14 days? → A: No. It only decides whether a new sign-in is asked (assumed).
- Q: Does a remembered device also skip the second step for changing methods or resetting a person? → A: No. Those need one passed within the last ten minutes, everywhere (assumed).
- Q: Who may have a device remembered, and after which method? → A: Everyone with a second step, administrators included, after any method or a recovery code (assumed).
- Q: What is "a device" here? → A: One browser on one address. The main address and a deck's own domain are remembered separately, and for one person at a time (assumed).
- Q: When is a device forgotten before the 14 days are over? → A: When any method is removed, on an administrator reset, when all sessions are ended (new password, signing out everywhere, closing the account), when the deck domain it was remembered on is lost, and when the person asks for it in the settings. Signing out does not forget it (assumed).
- Q: Does the person get a mail when a device is remembered? → A: No. It follows a second step they just passed, and the settings show how many devices are remembered (assumed).
- Q: Do sensitive changes need a recent second step? → A: Yes, for platform administrators and for the maintainers and owners of a deck (maintainer, 2026-12-31).
- Q: How recent, four or eight hours? → A: Four by default, for both groups, and each server can set another time (maintainer, 2027-01-01). The time counts from the second step itself and is not extended by use (assumed).
- Q: Which times can a server set? → A: Whole hours, from 1 to 24. With any other value the service does not start, so that a mistake cannot quietly turn the question off (assumed).
- Q: Which changes to a deck are sensitive? → A: Those that decide who has the deck, who gets in and what outsiders see: deleting it, handing it over, every change to members, invites and invite links, its address, public or private, surveys for visitors, direct publishing, and who sees a category, also when it is chosen for a new one. Not the name, the language, category names, other new categories, or anything done with cards (assumed).
- Q: What does it mean for platform administrators? → A: They have no special power over the settings of a deck; they act in the administration, or as a maintainer or owner of the deck. So both count: every change in the administration, and every change to the settings of a communal deck they maintain or own, the name and language included (assumed).
- Q: Is the change made by itself after the second step? → A: No. The person comes back to the same page and repeats it (assumed).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Set up a second step (Priority: P1)

Noa is a maintainer of her community's deck. In her settings she opens "Second step", chooses the authenticator app, scans the picture with her phone, types the six digits, and gets ten recovery codes to keep. On her laptop she adds a passkey as well.

**Why this priority**: Nothing can be required before it can be set up.

**Independent Test**: With a fresh account, set up an app and then a passkey, see both listed, save the recovery codes, and remove one again.

**Acceptance Scenarios**:

1. **Given** Noa has no second step, **When** she sets up an authenticator app and types the current code, **Then** the app is saved, this session counts as confirmed, and she is shown ten recovery codes once.
2. **Given** she scans the picture but types a wrong code, **When** she submits it, **Then** nothing is turned on and she can try again with the same picture.
3. **Given** Noa is on the same phone as her authenticator app, **When** she sets it up, **Then** she can open the app directly or copy the key as text instead of scanning.
4. **Given** a device that supports passkeys, **When** she adds a passkey and confirms with the device, **Then** it is listed with the day it was added and the day it was last used.
5. **Given** a browser that does not support passkeys, **When** she opens the page, **Then** the passkey option says it is not available in this browser and the app option still works.
6. **Given** she already has a method and confirmed it more than ten minutes ago, **When** she adds or removes a method or asks for new recovery codes, **Then** she is asked for the second step again first.
7. **Given** she asks for new recovery codes, **When** they are shown, **Then** none of the old ones work.
8. **Given** any method is added or removed, **Then** she gets a mail that says what changed and what to do if it was not her.
9. **Given** two of her devices are remembered, **When** she chooses "Forget remembered devices" in the settings, **Then** the next sign-in on each of them asks for the second step, and open sessions go on.

---

### User Story 2 - Pass the second step when signing in (Priority: P1)

Noa signs in on a new computer with a mailed link. Before anything of her account appears she is asked for the second step. She uses her passkey and lands on the card she was heading for.

**Why this priority**: A second step that is not asked for protects nothing.

**Independent Test**: With an account that has a method, sign in by mail link, password and Google; check that nothing of the account can be read or changed until the second step is passed, and that the original destination is kept.

**Acceptance Scenarios**:

1. **Given** Noa has a method and is on a device that is not remembered, **When** she signs in by mail link, password, Google or an invite, **Then** she is asked for the second step before she can see or change anything.
2. **Given** she is asked, **When** she enters the current app code, uses a passkey or enters an unused recovery code, **Then** she continues to where she was heading.
3. **Given** a wrong code, a code already used, or an expired one, **When** she submits it, **Then** she gets one message that says the code did not work and she stays on the page.
4. **Given** ten codes were tried in an hour, **When** another comes, right or wrong, **Then** it is refused with a message that says when to try again; her passkey still works.
5. **Given** she used a recovery code, **When** she tries the same one later, **Then** it is refused; and she got a mail that says one was used and how many are left.
6. **Given** she has not passed the second step, **When** she chooses "Sign out", **Then** the session ends.
7. **Given** she resets her password, **When** she opens the mailed link and chooses a new one, **Then** the second step is still asked for.
8. **Given** Avi has no method, **When** he signs in, **Then** nothing about signing in is different.
9. **Given** Noa was already signed in on her tablet when she turned the second step on from her laptop, **When** she next uses the tablet, **Then** it asks for the second step.
10. **Given** she ticked "Remember this device for 14 days" when passing the second step, **When** she signs out and signs in again on that device within 14 days, **Then** she is not asked for the second step; after 14 days she is.
11. **Given** she did not tick it, **When** she signs in again on that device, **Then** she is asked.
12. **Given** her device is remembered, **When** Avi, who also has a method, signs in on it, **Then** he is asked for his second step.
13. **Given** she signed in on a remembered device and passed the second step there yesterday, **When** she adds or removes a method, **Then** she is asked for the second step first.

---

### User Story 3 - Deck tools need a second step (Priority: P1)

Avi owns a family deck and has no second step. When he opens the deck he can read and add cards, and a notice says the deck tools are off until he sets up a second step. He follows it, finishes, comes back, and publishes the waiting cards.

**Why this priority**: This is the enforcement that was asked for.

**Independent Test**: With an owner and a maintainer without a method, check that every deck tool is refused on the server and not shown on the page while an editor's abilities work; set up a method and check that all tools are back without signing in again.

**Acceptance Scenarios**:

1. **Given** Avi is an owner or maintainer of a shared deck with no method, **When** he opens it, **Then** he sees what an editor sees plus a notice that says why the deck tools are off and leads to the setup.
2. **Given** the same, **When** a deck tool is used without going through the page, **Then** the server refuses it.
3. **Given** the same, **When** he looks for cards in private categories in the deck, search, Ask, Saved, the review list or his data export, **Then** he does not find them, except those an editor would, and no reminder or event notice tells him about them.
4. **Given** he finishes the setup, **When** he returns to the deck, **Then** all deck tools are back on this device at once.
5. **Given** Avi owns a personal deck, **When** he has no method, **Then** everything in that deck works as before and no notice is shown.
6. **Given** Yael is an editor, **When** Avi makes her a maintainer, **Then** the change is accepted, and Yael gets the deck tools once she has a second step.
7. **Given** Avi has no method and shares a page through his iPhone Shortcut to a deck where he could publish directly, **When** the share arrives, **Then** it waits for review and the share says that a second step is needed to publish directly.
8. **Given** a platform administrator has not passed a second step, **When** they open an administration page or use an administration action, **Then** it is refused and leads to the setup or to the second step; someone who is not an administrator still sees only "not found".
9. **Given** Avi wants to close his account and it owns a shared deck, **When** he has not passed a second step, **Then** he is asked to first, because closing can remove or hand over that deck.
10. **Given** Avi removes his last method, **When** he opens the deck, **Then** he has an editor's abilities and sees the notice again, on every device.
11. **Given** Avi passed the second step five hours ago, **When** he invites someone to his shared deck, **Then** he is asked for it again, nobody is invited yet, and he comes back to the same page to repeat it.
12. **Given** he passed it an hour ago, **When** he makes several sensitive changes, **Then** he is not asked.
13. **Given** he passed it five hours ago, **When** he renames the deck, publishes a card or adds a category without choosing who sees it, **Then** he is not asked.
14. **Given** a platform administrator who also owns a communal deck and passed it five hours ago, **When** they change any setting of that deck or anything in the administration, **Then** they are asked again; looking around does not ask.
15. **Given** an owner without a second step, **When** they try to hand over a shared deck, **Then** it is refused until they set one up.
16. **Given** Avi made his iPhone Shortcut before he had a second step, **When** he sets one up and shares a page, **Then** the share still waits for review and says that a new Shortcut token is needed; with a new one it is published directly.

---

### User Story 4 - Get back in after losing a device (Priority: P2)

Noa loses her phone. She signs in, enters a recovery code, removes the lost app and adds a new one. Yael loses her phone and her codes. She writes to the people who run the service; after making sure it is her, a platform administrator resets her second step, and she sets up a new one.

**Why this priority**: Without a way back, requiring a second step will sooner or later lock out the only owner of a deck. It comes after the first three because recovery codes already exist from Story 1.

**Independent Test**: Sign in with a recovery code and replace the app; then, as an administrator, reset another person's second step and check that they can sign in, have no method, and were told by mail.

**Acceptance Scenarios**:

1. **Given** Noa signed in with a recovery code, **When** she opens the second step settings within ten minutes, **Then** she can remove the lost method and add a new one without another code.
2. **Given** an administrator who has passed their own second step within ten minutes, **When** they reset a person by address, **Then** all methods and codes of that person are gone, all their sessions end, and the person gets a mail about it.
3. **Given** an address with no account or an account without a second step, **When** an administrator tries to reset it, **Then** they are told there is nothing to reset.
4. **Given** Yael was reset, **When** she signs in, **Then** no second step is asked for, and her shared decks show the notice until she sets one up again.

---

### User Story 5 - Use it on a deck's own domain (Priority: P3)

Noa's community deck has its own address. She signs in there and enters the code from her app.

**Why this priority**: Few decks have a domain, and the main address always works.

**Independent Test**: On a deck domain, sign in with an app code; then with an account that has only passkeys, follow the way to the main address and arrive back on the deck domain without a second prompt.

**Acceptance Scenarios**:

1. **Given** Noa signs in on a deck's domain, **When** she enters an app or recovery code there, **Then** she continues on that domain.
2. **Given** she has only passkeys, **When** she is asked on a deck's domain, **Then** she is offered to continue on the main address and is told why.
3. **Given** she already passed the second step on the main address, **When** she moves from there to the deck's domain, **Then** she is not asked again.
4. **Given** she has no second step and is a maintainer, **When** she opens the deck on its domain, **Then** the notice leads to the setup on the main address.
5. **Given** she has only passkeys and passed the second step five hours ago, **When** she makes a sensitive change on the deck's domain, **Then** she is led to the main address, is asked there even though she is signed in, and comes back able to make the change.

### Edge Cases

- A person is asked for the second step in the middle of writing a card, because the second step was turned on elsewhere: the unsaved text is still there after passing it.
- Two people type the same recovery code at the same moment, or one code is submitted twice: only one attempt succeeds.
- The clock on the phone is slightly off: a code from the step just before or just after is accepted; a larger difference is refused, and the message mentions the phone's clock.
- Setup is started and left: nothing is turned on, and starting again gives a new picture that replaces the old one.
- A code is guessed slowly over weeks: after 50 wrong codes in a row the app code stops being accepted until a passkey or recovery code is used or the person is reset.
- A session opened before this ships: people have no method then, so they stay signed in; maintainers and owners get the notice.
- A mailed link, or a move to a deck's domain, that was prepared before the second step was turned on, removed or reset cannot be used to skip it.
- A personal access token made before the second step was turned on stops working, because it cannot answer the question; the person makes a new one from a confirmed session. A share token or mail address made before keeps working, but what it sends waits for review.
- Someone without a second step is the only owner of a deck: the deck stays theirs; member requests, publishing and invites wait.
- A remembered laptop is lost: whoever has it still needs the first step. The person forgets all remembered devices in the settings, or sets a new password, which does the same.
- A device is remembered at the same moment as all sessions are ended or the last method is removed: it does not stay remembered.
- An invite sent by an owner who has not set up a second step keeps working, since they are still an owner.
- A reminder on a card that is only in private categories comes due while no owner has a second step, and nobody else may dismiss it: nobody is notified, that is recorded, and it is not sent later; it stays in the list of what is due for the first owner who sets one up.
- A passkey is copied or its use counter goes backwards: the attempt is refused.
- The last administrator loses every method: the people who run the server have a written procedure.
- An account that is closing keeps its methods for the 30 days in which it can be reopened; reopening asks for the second step.
- The stored app key can no longer be read by the service: the app code is refused, passkeys and recovery codes work, and the operators are alerted.
- Offline: cards already saved on the device stay readable as today; the second step needs a connection.
- A sensitive change is refused because the second step is too old: nothing of it is saved, also when the same request held a change that is not sensitive.
- A session that skipped the second step on a remembered device keeps the time of the real one, so its first sensitive change usually asks.
- An access token for tools keeps the time it was made with and cannot be asked. When the time of FR-035 is over it can still work with cards but make no sensitive change; the person makes a new one.

## Requirements *(mandatory)*

### Functional Requirements

**Methods and setup**

- **FR-001**: Any signed-in person MUST be able to set up an authenticator app (one) and passkeys (up to ten) as a second step, from their own settings on the main address.
- **FR-002**: An authenticator app MUST only take effect after a correct code from it has been entered. The key MUST be offered as a picture to scan, as text to copy and as a link that opens an app on the same device.
- **FR-003**: Setting up the first method MUST create ten one-time recovery codes, shown once, which can be copied. The person MUST be able to replace all of them at any time, and MUST see how many are left.
- **FR-004**: The settings MUST list each method with the day it was added and the day it was last used, and allow removing each.
- **FR-005**: Once a person has a method, adding or removing one, or replacing the recovery codes, MUST require a second step passed on this device within the last ten minutes. Being on a remembered device is not enough.
- **FR-006**: Removing the last method MUST turn the second step off: recovery codes are deleted, and no session of that person counts as confirmed any more. Removing any method MUST also forget all remembered devices.
- **FR-007**: The person MUST get a mail when a method is added or removed, when recovery codes are replaced, when one is used, when app codes stop being accepted after too many wrong ones (FR-013) and when an administrator resets them. The mail MUST NOT contain a code or key. A mail that cannot be sent MUST NOT undo the change.

**Asking for it**

- **FR-008**: When a person with a method signs in by any way there is, the new session MUST NOT give access to anything of the account, except passing the second step and signing out, until it is passed. The only exception is a device remembered for that person (FR-033). This MUST be enforced on the server for every action, including ones added later.
- **FR-009**: The second step MUST be passed with any one of: the current app code, a passkey registered by that person, or an unused recovery code.
- **FR-010**: An app code MUST be accepted once only, and only from the current 30-second step or the one before or after. A recovery code MUST be accepted once only.
- **FR-011**: After passing, the person MUST arrive where they were heading, and text not yet saved on the device MUST be kept.
- **FR-012**: Every wrong, used or expired code MUST give the same answer.
- **FR-013**: Tries MUST be limited to ten app codes and, counted separately, ten recovery codes per person per hour, counted before the code is checked. After 50 wrong app codes in a row, app codes MUST stop being accepted until a passkey or recovery code succeeds or the person is reset. Neither limit may stop a passkey.
- **FR-014**: Resetting a password or asking for a mailed link MUST NOT remove or skip the second step. Setting a new password MUST forget all remembered devices.
- **FR-015**: Turning the second step on MUST apply to sessions already open on the person's other devices.
- **FR-016**: A session made from a confirmed one, on a deck's domain or for a personal access token, MUST count as confirmed exactly when the session it came from does, and MUST stop counting when the second step is turned off or reset.

- **FR-033**: When passing the second step, the person MUST be able to choose that this device is remembered; the choice MUST be off by default. For 14 days from that moment, a new sign-in of the same person in the same browser on the same address MUST NOT ask for the second step. The time MUST NOT be extended by signing in, and the first step MUST always be needed. What the device keeps MUST be stored by the service so that a copy of the database cannot be used in its place.
- **FR-034**: The settings MUST show how many devices are remembered and allow forgetting all of them at once. All of them MUST also be forgotten when any method is removed, on a reset and whenever all sessions of the person are ended, and those of a deck's domain when that domain fails or is removed.

**Requiring it**

- **FR-017**: In a shared or communal deck, a maintainer or owner whose session has not passed a second step MUST have exactly an editor's abilities, for actions and for what they can see, reminders and event notices included. This MUST hold for every current and future action and list, and be enforced on the server.
- **FR-018**: The stored role MUST NOT change because of FR-017. Promotions, invites and hand-overs MUST work as before whether or not the person receiving the role has a second step.
- **FR-019**: Where a person's abilities are lowered, the deck MUST show a notice that says so, says why, and leads to the setup. The notice MUST NOT be shown in personal decks, to editors and readers, or once the second step is passed.
- **FR-020**: Personal decks MUST NOT be affected.
- **FR-021**: Platform administration MUST require a passed second step. A person who is not an administrator MUST still get "not found"; someone who has yet to pass their second step gets the answer of FR-008 there as everywhere.
- **FR-022**: Closing an account that owns a shared or communal deck MUST require a second step passed within the time of FR-035, as deleting the deck does.
- **FR-023**: Direct publishing of something sent in without a session (Shortcut, mail) MUST only happen for a sharer who has a method, through a token or mail address made in a session that had passed a second step. Older ones MUST NOT start to count after a setup, and none counts any more once the last method is removed. Otherwise it MUST wait for review and be prepared with only what an editor may see, and the share MUST show that reason. The mail about the first method MUST say that older tokens and addresses need to be made again to publish directly.
- **FR-035**: In a shared or communal deck, these changes MUST require a second step passed recently, which means within the last four hours unless the server sets another time, in whole hours from 1 to 24: deleting the deck; handing it over; inviting, changing the role of or removing a member; cancelling an invite; making or revoking an invite link; changing its address, whether it is public, whether visitors see surveys, whether shares publish directly, or who sees a category, also when a new category is made with that choice. A person without a second step MUST be refused them, handing over included.
- **FR-036**: For a platform administrator, every change in the administration, and every change to the settings or categories of a communal deck they maintain or own, MUST require a second step passed within the time of FR-035. Reading MUST need only a passed one. The reset of FR-024 keeps its ten minutes.

**Getting back in**

- **FR-024**: A platform administrator with a second step passed within the last ten minutes MUST be able to reset a person by address: methods and recovery codes deleted, all sessions ended, remembered devices forgotten, unused moves to a deck's domain voided, notifications to their devices stopped, the person told by mail. Their share tokens stay but can only propose, also after a new setup, and the mail MUST say so.
- **FR-025**: The people who run the server MUST have a written procedure for resetting an administrator when no other administrator can.

**Deck domains**

- **FR-026**: On a deck's own domain, app codes and recovery codes MUST work. Passkeys and all setup MUST be on the main address, and the page MUST offer the way there.

**Privacy and language**

- **FR-027**: Keys MUST be stored so that a copy of the database alone cannot be used to make app codes, and recovery codes so that they cannot be read back.
- **FR-028**: The data export MUST list the methods, codes and remembered devices with their dates only, never a key or code. Erasing an account MUST erase them.
- **FR-029**: The second step page at sign-in MUST be in English, like the sign-in page. The settings page and the notice MUST follow the language rules of the screens they are on.
- **FR-030**: Every page of this feature MUST be usable with a keyboard and a screen reader; the code field MUST accept pasting and the phone's code suggestion.

### Accountability

- **FR-031**: Every pass and refusal of the second step, every sign-in that skipped it on a remembered device, every remembering and forgetting of a device, every change of methods, every reset, every refusal because a second step is missing or too old, every lowering of a role and every share held because of it MUST be recorded as a decision with its reason, using ids and never codes, keys or addresses.
- **FR-032**: Operators MUST be alerted when code refusals are far above normal, when a stored key cannot be read, and on every administrator reset.

### Key Entities

- **Authenticator app**: a person's one app; when it was set up and last used, the last code step used, wrong codes in a row. Belongs to one person.
- **Passkey**: a credential on a device or in a password manager; when it was added and last used. Up to ten for each person.
- **Recovery code**: a one-time code; whether and when it was used. Ten at a time for each person.
- **Passkey prompt**: the short-lived question a device answers when a passkey is added or used; belongs to one session, used once.
- **Remembered device**: a browser on one address where one person need not repeat the second step; when the step was passed there and when remembering ends.
- **Session**: gains the moment the second step was passed, if it was.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person sets up an authenticator app, from opening the settings to having saved recovery codes, in under three minutes.
- **SC-002**: Passing the second step adds no more than 15 seconds to a sign-in with an app code, and 5 seconds with a passkey.
- **SC-003**: With only a person's mailbox, password or Google account, and no device remembered for that person, nothing of an account that has a second step can be read or changed: zero successful attempts across every action the service offers.
- **SC-004**: In shared decks, zero deck tools work for a maintainer or owner without a second step, checked for every deck tool there is; all editor abilities work.
- **SC-005**: After setup, all deck tools are back within one page load, without signing in again.
- **SC-006**: Four weeks after release, at least 90% of maintainers and owners who opened a shared deck in that time have a second step.
- **SC-007**: A person who has a recovery code gets back in without help; a person without one is reset by an administrator in under two minutes of the administrator's time.
- **SC-008**: Someone guessing app codes for one account has less than a 1 in 5,000 chance of ever succeeding before app codes stop being accepted, for each run of wrong codes.
- **SC-009**: People without a method, who are not maintainers or owners of a shared deck, see no change in any existing screen other than the new settings entry.
- **SC-010**: No change listed in FR-035 or FR-036 succeeds with a second step older than the time set (four hours by default), and nobody is asked twice within that time for those changes.

## Assumptions

- Maintainers and owners have a phone or a computer that can hold an authenticator app or a passkey.
- The first method is set up with an ordinary session. Someone who already controls the mailbox of a person without a second step, or finds their signed-in device open, could set up their own; the mail notice and the administrator reset are the answer to that.
- On a remembered device the first step alone is enough for 14 days. Someone who has that device, unlocked, with the person's mailbox on it gets in; the choice being off by default, the fixed time and the ways to forget are the answer to that.
- A platform administrator checks who a person is outside the app (for example by phone); the app does not guide that.
- Operators tell the existing maintainers and owners before the release.
- **E2E tier**: smoke for setting up an app, signing in with it and getting the deck tools; full for passkeys, recovery codes, remembering a device, reset, refusals and deck domains. The time for sensitive changes is checked below the browser, by moving the stored time back.
- **Out of scope**: codes by text message or mail; a passkey instead of the first step; a list or names of single remembered devices; a prompt for every single sensitive change (once in the time set is enough); repeating a refused change by itself; a switch for each deck; naming passkeys; passkeys on deck domains; a list of members without a second step; a grace period.
