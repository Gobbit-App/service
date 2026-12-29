# Contract: the web frame (D588–D590)

## `apps/web/src/i18n/reader-frame.ts`

Two lists of route ids, exactly as generated in `routeTree.gen.ts` (amended 2026-12-29 to the ids that exist):

- **Reader** (the person's reader language): `/`, `/d/$slug`, `/d/$slug/`, `/d/$slug/browse`, `/d/$slug/c/$category`, `/d/$slug/favorites`, `/d/$slug/upcoming`, `/d/$slug/to-check`, `/d/$slug/archived`, `/d/$slug/search`, `/i/$itemId`, `/notifications`, `/saved`, `/settings`, `/settings_/profile`, `/settings_/delete`.
- **English** (unchanged in this feature, FR-010): `/d/$slug/new`, `/i/$itemId_/edit`, `/share`, `/d/$slug/shares`, `/d/$slug/review`, `/d/$slug/import`, `/d/$slug/links`, `/d/$slug/log`, `/d/$slug/settings`, `/admin/waitlist`, `/admin/decks`, `/admin/domains`, `/account/reopen`, `/set-password`, `/sign-in`, `/auth/error`, `/join`.

A route moves to the Reader list in the same commit as its Hebrew copy: `/saved` with T067, `/settings_/delete` with T031.

`useFrameLanguage(): Language` takes the deepest matched route: reader → `useReaderLanguage()`, English → `'en'`, no match (not found) → `useReaderLanguage()`.

Test: every route id is in exactly one list, so a new route fails until it is classified.

## `apps/web/src/i18n/reader-language.ts`

- `useReaderLanguage(): Language`: `me.readerLanguage` from the query cache, else the device value, else `'en'`; synchronous on the first render, offline included (FR-007).
- `useReaderLanguageReady(): boolean`: true when the `me` cache or the device value holds a language, or the `me` request has settled (a failure falls back to English). Reader routes show the existing loading view until it is true, which only happens on a first sign-in on a new device, so nobody sees an English, left-to-right flash before `me` returns Hebrew (SC-004).
- The device value is `{ userId, language, pending }`.
- `useSetReaderLanguage()`: writes the `me` cache and the device value (`pending: true`) at once, then `PUT /me/reader-language`; success clears `pending`, failure keeps it.
- When `me` arrives: a `pending` device value whose `userId` is `me.user.id` is re-sent; a value from another user is dropped; otherwise the server value is stored.
- `signOut` removes the device value.

## Root

`RootLayout` sets `lang` and `dir` on `.app` from `frameOf(useFrameLanguage())`. `<html lang="en">` stays (D498). 054's Join, consent wall, welcome and own-deck note keep their own frame from the deck, and each sets both `lang` and `dir` always (an English deck included), so a Hebrew reader never sees an English deck's welcome right to left (`DeckWelcome` today leaves them unset for English and changes in T054).

## Copy

Each reader component, and each shared primitive with its own words, reads `SOME_COPY[useFrameLanguage()]`. Dates use the browser's locale, never the frame; only the words around them come from copy (D591); problems are worded by the web in the frame language (D592).
