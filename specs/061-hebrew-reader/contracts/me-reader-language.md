# Contract: the reader language on `/me` (D586, D587)

## `GET /me` (changed)

`meSchema` (`@gobbit/shared` `schemas/auth.ts`) gains one field:

```jsonc
{
  "user": {},
  "profile": {},
  "decks": [],
  "isPlatformAdmin": false,
  "analyticsConsent": {},
  "readerLanguage": "he", // 'en' | 'he'; 'en' when never set
}
```

## `PUT /me/reader-language` (new)

Copies the `PUT /me/analytics-consent` sibling.

- Security: `AUTH_SECURITY` (session cookie or bearer).
- Body `setReaderLanguageSchema`: `{ "language": "en" | "he" }`, strict.
- `200` `readerLanguageSchema`: `{ "language": "en" | "he" }`, the saved value; the same answer when unchanged (idempotent, safe to re-send after offline).
- Problems: `400` (unknown value or extra key), `401`.
- Decision event `me.reader_language`: `changed` (reason `own_choice`) or `unchanged`; requestId, user id, language.

## Adoption (no route)

`usersService.adoptInviteLanguage(r, userId) → Promise<'set' | 'kept'>`, called inside each door's transaction right after the membership is accepted, only when the deck the door holds has `language === 'he'` (`invite-links.repo.accept` returns the deck's `language` for this). The door returns the outcome with its result; the caller records the event after the transaction commits through `usersService.recordLanguageAdopted(outcome, { userId, deckId, door, requestId })`, in three places: the magic-link callback, `finishGoogle` and `invite-links.service.accept`.

| Door                                    | Where                                             | `door`            |
| --------------------------------------- | ------------------------------------------------- | ----------------- |
| Mail invite for a known person          | `auth.service` `inviteUser`                       | `membership_invite` |
| Mail invite to a new address            | `auth.service` `deckInviteUser`                   | `deck_invite`     |
| Waitlist invite with a ride-along deck  | `auth.service` `waitlistUser` (deck accepted)     | `waitlist_invite` |
| Invite link, signed out                 | `auth.service` `inviteLinkUser`                   | `link_invite`     |
| Invite link, signed in (Join)           | `invite-links.service` `accept`                   | `link_invite`     |

Decision event `users.reader_language_adopted`, after commit and only when the deck is Hebrew (a rolled-back sign-in records nothing): `set` (reason = `door`) or `kept` (reason `already_set`). An English deck records nothing. A deck's later language change, sign-in, Google sign-in and joining without an invite never call it.
