# Contract: deck language in the API

All changes are additive. Regenerate the client with `pnpm api:openapi`.

## Deck DTO (`deckSchema`, every deck read)

```ts
language: 'en' | 'he'   // personal decks are always 'en'
```

It appears on `GET /decks`, `GET /decks/{id}` (`deckDetailSchema`), and the create and update answers.

## `PATCH /decks/{id}` (`deckPatchSchema`, strict)

```ts
language?: 'en' | 'he'
```

| Caller | Deck | Answer |
| --- | --- | --- |
| owner or co-owner | shared / communal | 200 with the updated deck. `purgeDeck` runs; `deck.update` is logged with `changes: ['language'], language`. |
| maintainer (has `deck.update`) | any | 403 `ownerRequired` problem; `deck.update` logged `refused · not_owner` |
| owner | personal (`kind = 'personal'`, default or not) | 409 `PERSONAL_DECK_PROBLEM`; `deck.update` logged `refused · personal_deck` |
| any | value not in the enum | 400 validation problem (strict schema) |

`deck.create` doesn't accept `language`: new decks start English, and the owner changes it in settings.

## Invite preview (`invitePreviewSchema`)

```ts
language?: 'en' | 'he'   // present only when state === 'waiting', like deckName
```

It is used by `GET /invites/preview?t=…` (JSON, Join screen) and by the server-rendered `/s/invite?t=…` page.

## `POST /auth/magic-link`

The request and the answer are unchanged. When `invite` names a waiting link, the sign-in mail is written in that link's deck language. Otherwise it is English.

## `/s/invite?t=…` (HTML, outside OpenAPI)

For a waiting link to a Hebrew deck, the page has:

- `<html lang="he" dir="rtl">`, `og:locale` `he_IL`;
- a Hebrew `<title>`, `og:title` and `og:description`;
- a Hebrew open label.

In every other case the page is byte-identical to today's.

## Public pages `/p/{slug}…` (HTML, outside OpenAPI)

For a public Hebrew deck:

- the frame is `lang="he" dir="rtl"`, `og:locale` `he_IL`;
- labels, notices, event dates and the consent banner are Hebrew;
- a 404 or 400 under that deck for an unknown category or a bad cursor is Hebrew.

These stay byte-identical to today, in English:

- unknown slugs, private decks and every other "not public" answer (D174);
- a missing or non-public card (`/p/{slug}/i/{id}`): the card is looked up before its deck is known;
- every 429.
