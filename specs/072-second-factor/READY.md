STATUS: IMPLEMENTED

# 072 second step at sign-in — readiness

Spec, plan and tasks are complete, with no open blocking question. The new server secret was approved on 2026-12-31, and remembering a device for 14 days and asking again for sensitive changes were added the same day. The setting for how long sensitive changes stay open was added on 2027-01-01.

## Decisions to check

1. **A new required server secret, approved on 2026-12-31.** `SECOND_STEP_KEY` protects the stored authenticator app keys, so a leaked copy of the database cannot make codes. Each server needs its own value before the release is deployed, or the app does not start. Merging this spec lets a machine start building it.
2. **A maintainer or owner without a second step is lowered, not locked out.** They keep the role and can read and edit, but the maintainer and owner tools are closed until they set one up. A notice tells them, and only them.
3. **It applies from the first deploy.** There is no grace period and no switch, because a grace period needs a date someone must remember. Maintainers, owners and administrators should be told beforehand; setting up takes about two minutes.
4. **Who must have it**: maintainers and owners of shared and communal decks (including whoever owns a deck through the account it belongs to), and platform administrators. Owners of only a personal deck are not affected. Readers and editors may turn it on.
5. **Whoever has a second step is asked at every new sign-in, unless they had the device remembered.** Ticking "Remember this device for 14 days" skips the second step at later sign-ins in that browser. The mail link, password or Google is always still needed. The 14 days are the maintainer's decision; these details are assumed:
   - It is off until ticked, and signing in again does not extend the 14 days.
   - Everyone may use it, administrators too, also after a recovery code. No mail is sent about it.
   - Changing the second step, or resetting someone else's, still asks unless it was passed in the last ten minutes. Sensitive changes ask again after four hours by default (point 11).
   - It counts for one browser on one address, so a deck's own domain is remembered separately.
   - All devices are forgotten when a method is removed, a new password is set, the person signs out everywhere, closes the account or is reset, or chooses "Forget remembered devices" in the settings. An ordinary sign-out keeps the device remembered.
   - Whoever holds a remembered device with the person's mailbox open on it can sign in during those days.
6. **A platform administrator can reset a person's second step.** This is the way back when the phone and the ten recovery codes are all lost. The administrator must check who the person is outside the app. The person is signed out everywhere and gets a mail. A deck owner cannot do this.
7. **Shares sent from the iPhone Shortcut or by mail wait for review** when the maintainer who sends them has no second step. After setting one up, they need a new Shortcut token or mail address to publish directly again; the old ones keep working, but what they send waits for review. Otherwise a token made earlier by someone in the person's mailbox would publish without any second step. The mail about the setup says so.
8. **Passkeys work only on the main address.** On a deck's own domain a person uses the app code or a recovery code; someone with only passkeys is sent to the main address to continue.
9. **Personal access tokens made before a person turns on the second step stop working** and must be made again. Otherwise an old token would be a way around it. Shortcut tokens and mail addresses are different (point 7).
10. **Closing an account that owns a shared deck needs the second step**, as recent as for deleting the deck (point 11), because it affects other people's deck.
11. **Sensitive changes ask for the second step again when the last one is more than four hours old.** The maintainer decided the four hours and that each server can set another time, with the optional setting `SENSITIVE_SECOND_CHECK_WINDOW` (approved on 2027-01-01). Nothing has to be set for the release. Using Gobbit does not extend the time.
    - The setting is a whole number of hours, from 1 to 24 (assumed). With any other value the app does not start, so a mistake such as `240`, meant as minutes, cannot quietly switch the question off.
    - **Maintainers and owners of shared and communal decks** are asked for: deleting the deck, handing it over, every change to members, invites and invite links, the deck's address, public or private, surveys for visitors, direct publishing, and who sees a category.
    - **They are not asked for**: the deck's name and language, category names, new categories (unless made with a choice of who sees them), and everything done with cards, publishing included.
    - **Platform administrators** are asked for every change in the administration. That is wider than the request: it includes inviting people from the waitlist. Administration gives no power over a deck's own settings, so the request was also read as: an administrator who maintains or owns a communal deck is asked for every settings change there, even the name.
    - The refused change is not made. After the second step the person is back on the same page and repeats it.
    - Personal access tokens cannot be asked, so they stop making these changes when that time has passed since the second step of the session they were made from. Working with cards goes on.
12. **Reminders and event notices about private cards do not reach a maintainer or owner without a second step.** A notice shows the card's title, which they may not see. Notices about other cards still arrive. From the first deploy until an owner sets up a second step, a reminder on a card that is only in private categories may reach nobody. It is not sent later, but stays in the list of what is due.
13. **Creating a communal deck does not ask for the second step (assumed).** `main` gained admin-only communal decks while this was built. An administrator without a second step can create one, but is only an editor in it until they set one up.

## Deviations

- **From the request**: enforcement also covers platform administrators, closing an account that owns a shared deck, and direct publishing of shares. Without these there would be a way around the rule.
- **From the request**: recovery codes and the administrator reset were not asked for. Without them, a lost phone would mean a lost account.
- **From the roadmap**: this is not an item of its own there. It answers only the second-step part of the open question in Phase 18; the rest stays open.
- **From the password feature (065)**: that spec left the second step out, to be a separate feature. This is it.
- **From the rule that limits can be tuned per server**: the time for sensitive changes can be set, but the other limits (tries, the ten minutes, the 14 days, number of passkeys) are fixed in the code, as in 065. They are security limits, and each setting would need its own approval.

No review findings were skipped.

## Other clarification assumptions

- One authenticator app and up to ten passkeys per person; any one is enough.
- Recovery codes exist only beside a method and are deleted with the last one.
- Anyone can turn the second step off by removing the last method; a maintainer or owner is then lowered again.
- A deck owner cannot turn the rule off for a deck.
- A passkey does not replace the mail link, password or Google in this feature.
- A lowered owner has exactly an editor's abilities; leaving a deck and personal settings stay available.
- The members list shows the stored role and does not tell others who has no second step.
- The first setup needs only an ordinary session, so someone who already controls a person's mailbox or signed-in device could set up their own. The mail notice and the reset are the answer.

## Not confirmed yet

- Passkeys in the automated browser tests on the local test stack: checked by task T003.
- A real phone with a real authenticator app and passkey: checked by hand in task T052.
- The latest versions of the two new libraries (passkeys and QR codes): looked up when they are added.
- The security checklist has 33 open questions for the reviewer. They are not ticked by this run.

## Constrained-Field Coverage (final analyze)

| Field | Tasks | Result |
|-------|-------|--------|
| `authenticator_apps.user_id`, `key_sealed`, `confirmed_at`, `last_step`, `wrong_in_a_row`, `last_used_at`, `created_at` | T004 | covered |
| `passkeys.id`, `user_id`, `credential_id`, `public_key`, `sign_count`, `transports`, `last_used_at`, `created_at` | T004 | covered |
| `recovery_codes.user_id`, `code_hash`, `used_at`, `created_at` | T004 | covered |
| `passkey_challenges.session_id`, `purpose`, `challenge`, `expires_at` | T004 | covered |
| `remembered_devices.token_hash`, `user_id`, `domain_id`, `passed_at`, `expires_at` | T004 (also T009, T010, T028) | covered |
| `sessions.second_step_at` | T004, T010 | covered |
| `magic_links.second_step_at` | T004, T048 | covered |
| `ingest_tokens.second_step_at` | T004, T017, T039, T043 | covered |
| `ingest_jobs.auto_publish`, `raw` (`stepPassed`) | T004, T039 | covered |
| `SecondStepCode.code`, `SecondStepCode.remember`, `PasskeyAnswer.credential`, `PasskeyAnswer.remember` | T005 | covered |
| `SecondStepReset.email` | T005, T043 | covered |

## Review stages

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 12 | 12 | 0 |
| ponytail-review | 1 | 2 | 2 | 0 |
| security-audit | 1 | 6 | 6 | 0 |
| readiness | 2 | 2 | 2 | 0 |
| remember a device (added 2026-12-31) | 2 | 5 | 5 | 0 |
| recent second step for sensitive changes (added 2026-12-31) | 1 | 4 | 4 | 0 |
| automated review of the pull request (2026-12-31) | 2 | 5 | 5 | 0 |
| setting for the time of sensitive changes (added 2027-01-01) | 1 | 1 | 1 | 0 |
