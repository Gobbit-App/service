# API contract: Self-serve export and delete (060)

All routes are OpenAPI routes (`pnpm api:openapi`), and errors are `application/problem+json`. DTOs live in `@gobbit/shared`.

## Export

### `GET /me/export` — signed in

- **200** `application/json`: an `AccountExport` document ([export-format.md](export-format.md)).
- **429** `/problems/rate-limited` when over `EXPORT_PER_HOUR` (2 per clock hour) (with `Retry-After`).

## Account deletion

### `GET /me/deletion` — signed in

**200**:

```json
{
  "blocked": null,
  "undoDays": 7,
  "decks": [
    {
      "deckId": "…",
      "name": "Family recipes",
      "outcome": "handover",
      "coOwners": [{ "userId": "…", "name": "Dana" }],
      "heirUserId": "…"
    },
    { "deckId": "…", "name": "Book club", "outcome": "waiting", "coOwners": [], "heirUserId": null },
    { "deckId": "…", "name": "Drafts", "outcome": "removed", "coOwners": [], "heirUserId": null }
  ]
}
```

- `blocked`: `"platform_admin"` or `null`.
- `outcome`: one of `handover`, `waiting` or `removed`.
- The personal deck is never listed; it always goes.

### `POST /me/deletion` — signed in

The body must match the server's plan:

```json
{
  "confirm": true,
  "decks": [{ "deckId": "…", "outcome": "handover", "heirUserId": "…" }]
}
```

Answers:

- **204**: the account is closed, the session cookie is cleared, and the closing mail is sent.
- **403** `/problems/platform-admin`.
- **409** `/problems/deletion-changed`: a deck's outcome or heir no longer matches. Refetch the preview.
- **422** `/problems/validation`: a malformed body or `confirm` is not `true`. A `heirUserId` that is not (or no longer) one of the deck's co-owners answers 409, like any other change.

### `POST /auth/reopen` — anonymous, rate limited per IP

The body is `{ "token": "…" }`.

- **204**: the account is reopened and a session cookie is set.
- **410** `/problems/account-gone`: the token is unknown, already used, expired, or the erasure has started or finished. This is the only refusal.
- **429** `/problems/rate-limited`.

## Hand-over

### `PUT /decks/{id}/owner` — signed in, account owner of the deck

The body is `{ "userId": "…" }`.

- **204**: ownership moved, and the caller stays as a co-owner.
- **403** `/problems/forbidden`: the caller is not the account owner (co-owners included; D50 rule).
- **404**: the deck is not visible to the caller.
- **422** `/problems/validation`, with one of these reasons:
  - `personal_deck`;
  - `not_member`: the target is not a live accepted member;
  - `self`.

## Platform admin (behind the `/admin/*` guard)

### `GET /admin/decks/waiting`

**200**:

```json
{
  "decks": [
    {
      "deckId": "…",
      "name": "…",
      "slug": "…",
      "waitingSince": "…",
      "members": [{ "userId": "…", "name": "…", "role": "maintainer", "joinedAt": "…" }]
    }
  ]
}
```

No addresses.

### `PUT /admin/decks/{id}/owner`

The body is `{ "userId": "…" }`.

- **204**.
- **422** `not_waiting` or `not_member`.

### `DELETE /admin/decks/{id}`

- **204**: the waiting deck is soft-deleted; public pages are purged and its media deleted.
- **422** `not_waiting`.

## Changed behaviour on existing routes

| Route | Closed address (during the window) |
| --- | --- |
| `POST /auth/magic-link`, sign-in gate | same 202 as today; no link created, no mail (`auth.magic_link · dropped · account_closed`) |
| `POST /waitlist`, landing form | same 202 or 303; no entry, no mail |
| Invite callback, link invite accept, waitlist invite, Google callback | registration refused with `AccountClosed`. Google redirects to `/auth/error?reason=closed`, the others to their existing generic invalid-link answer |
| `POST /decks/{id}/invites` to the address | created as today; the mail is dropped; the row is deleted at erasure |
| Any request with a session of the closed account | 401 (the session is revoked, and `findActiveByTokenHash` skips deleted users) |

## Mails

| Mail | To | Language | Content |
| --- | --- | --- | --- |
| Account closed | the person (sent once, bypassing the closed-address drop) | English (deckless) | what happened to their decks (counts), the erasure date, the "Reopen my account" link `/account/reopen?t=…` |
| You now own a deck | the new owner | the deck's language | deck name, who handed it over (display name), link to the deck |
| A deck needs an owner | every `PLATFORM_ADMINS` address | English | deck name, member count, link to `/admin/decks` |
