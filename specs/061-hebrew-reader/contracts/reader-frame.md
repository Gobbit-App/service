# Contract: the web frame (D588–D590)

## `apps/web/src/i18n/reader-frame.ts`

Two lists of route ids, taken from `routeTree.gen.ts` (the task pins the exact strings):

- **Reader** (the person's reader language): `/`, `/d/$slug` and its index, browse, `c/$category`, favorites, upcoming, archived and search; `/i/$itemId`; `/notifications`; `/settings`; `/settings/profile`.
- **English** (unchanged in this feature, FR-010): the editor (`/d/$slug/new`, `/i/$itemId/edit`), `/share`, shares, review, import, links, log, deck settings, `/admin/*`, `/sign-in`, `/auth/error`, `/join`.

`useFrameLanguage(): Language` takes the deepest matched route: reader → `useReaderLanguage()`, English → `'en'`, no match (not found) → `useReaderLanguage()`.

Test: every route id is in exactly one list, so a new route fails until it is classified.

## `apps/web/src/i18n/reader-language.ts`

- `useReaderLanguage(): Language`: `me.readerLanguage` from the query cache, else the device value, else `'en'`; synchronous on the first render, offline included (FR-007).
- `useSetReaderLanguage()`: writes the `me` cache and the device value (`pending: true`) at once, then `PUT /me/reader-language`; success clears `pending`, failure keeps it.
- When `me` arrives: a `pending` device value is re-sent; otherwise the server value is stored.
- `signOut` removes the device value.

## Root

`RootLayout` sets `lang` and `dir` on `.app` from `frameOf(useFrameLanguage())`. `<html lang="en">` stays (D498). 054's Join, consent wall, welcome and own-deck note keep their own frame from the deck.

## Copy

Each reader component, and each shared primitive with its own words, reads `SOME_COPY[useFrameLanguage()]`. Dates take `dateLocale` from the same frame (D591); problems are worded by the web in the frame language (D592).
