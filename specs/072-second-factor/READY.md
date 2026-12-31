STATUS: READY

# 072 second step at sign-in — readiness

Spec, plan and tasks are complete, with no open blocking question. **One approval is needed before merging**: see the first decision.

## Decisions to check

1. **A new required server secret needs the maintainer's approval.** `SECOND_STEP_KEY` protects the stored authenticator app keys, so a leaked copy of the database cannot make codes. Each server needs its own value before the release is deployed, or the app does not start. Merging this spec lets a machine start building it; the work stops at its first task until the approval date is written in the plan.
2. **A maintainer or owner without a second step is lowered, not locked out.** They keep the role and can read and edit, but the maintainer and owner tools are closed until they set one up. A notice tells them, and only them.
3. **It applies from the first deploy.** There is no grace period and no switch, because a grace period needs a date someone must remember. Maintainers, owners and administrators should be told beforehand; setting up takes about two minutes.
4. **Who must have it**: maintainers and owners of shared and communal decks (including whoever owns a deck through the account it belongs to), and platform administrators. Owners of only a personal deck are not affected. Readers and editors may turn it on.
5. **Whoever has a second step is asked at every new sign-in, on every device.** There is no "remember this device". They are not asked again while they stay signed in, except to change the second step itself.
6. **A platform administrator can reset a person's second step.** This is the way back when the phone and the ten recovery codes are all lost. The administrator must check who the person is outside the app. The person is signed out everywhere and gets a mail. A deck owner cannot do this.
7. **Shares sent from the iPhone Shortcut or by mail wait for review** when the maintainer who sends them has no second step. With one, they publish directly as before.
8. **Passkeys work only on the main address.** On a deck's own domain a person uses the app code or a recovery code; someone with only passkeys is sent to the main address to continue.
9. **Personal access tokens made before a person turns on the second step stop working** and must be made again. Otherwise an old token would be a way around it.
10. **Closing an account that owns a shared deck needs the second step**, because it affects other people's deck.

## Deviations

- **From the request**: enforcement also covers platform administrators, closing an account that owns a shared deck, and direct publishing of shares. Without these there would be a way around the rule.
- **From the request**: recovery codes and the administrator reset were not asked for. Without them, a lost phone would mean a lost account.
- **From the roadmap**: this is not an item of its own there. It answers only the second-step part of the open question in Phase 18; the rest stays open.
- **From the password feature (065)**: that spec left the second step out, to be a separate feature. This is it.
- **From the rule that limits can be tuned per server**: the limits here (tries, times, number of passkeys) are fixed in the code, as in 065. They are security limits, and each setting would need its own approval.

No review findings were skipped.

## Other clarification assumptions

- One authenticator app and up to ten passkeys per person; any one is enough.
- Recovery codes exist only beside a method and are deleted with the last one.
- Anyone can turn the second step off by removing the last method; a maintainer or owner is then lowered again.
- A deck owner cannot turn the rule off for a deck.
- A passkey does not replace the mail link, password or Google in this feature.
- A lowered owner has exactly an editor's abilities; leaving a deck and personal settings stay available.
- The members list shows the stored role and does not tell others who has no second step.
- Mails and notices for maintainers still go to a lowered maintainer.
- The first setup needs only an ordinary session, so someone who already controls a person's mailbox or signed-in device could set up their own. The mail notice and the reset are the answer.

## Not confirmed yet

- Passkeys in the automated browser tests on the local test stack: checked by task T003.
- A real phone with a real authenticator app and passkey: checked by hand in task T052.
- The latest versions of the two new libraries (passkeys and QR codes): looked up when they are added.
- The security checklist has 24 open questions for the reviewer. They are not ticked by this run.

## Constrained-Field Coverage (final analyze)

| Field | Tasks | Result |
|-------|-------|--------|
| `authenticator_apps.user_id`, `key_sealed`, `confirmed_at`, `last_step`, `wrong_in_a_row`, `last_used_at`, `created_at` | T004 | covered |
| `passkeys.id`, `user_id`, `credential_id`, `public_key`, `sign_count`, `transports`, `last_used_at`, `created_at` | T004 | covered |
| `recovery_codes.user_id`, `code_hash`, `used_at`, `created_at` | T004 | covered |
| `passkey_challenges.session_id`, `purpose`, `challenge`, `expires_at` | T004 | covered |
| `sessions.second_step_at` | T004, T010 | covered |
| `magic_links.second_step_at` | T004, T048 | covered |
| `ingest_jobs.auto_publish` | T004, T039 | covered |
| `SecondStepCode.code`, `PasskeyAnswer.credential` | T005 | covered |
| `SecondStepReset.email` | T005, T043 | covered |

## Review stages

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 12 | 12 | 0 |
| ponytail-review | 1 | 2 | 2 | 0 |
| security-audit | 1 | 6 | 6 | 0 |
| readiness | 2 | 2 | 2 | 0 |
