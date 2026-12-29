# Data model: Hebrew chrome, part 2 (061)

## `users` (changed)

| Column            | Type        | Rule                                                                                                            |
| ----------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| `reader_language` | `text NULL` | `CHECK (reader_language IN ('en','he'))` (`users_reader_language_known`). Null = never set, read as `en` (D585). |

- **Migration**: `<next>_reader_language` (the next free number when the switch PR is built (`0047` on 2026-12-29)) adds the column and the CHECK; the hand-written down file drops both. No backfill: existing people stay null and keep English (FR-006).
- **Drizzle**: `readerLanguage` on `users` with the CHECK.

### State

```text
null ──(joins a Hebrew deck by invite, D587)──▶ 'he'
null ──(chooses in Settings, D586)───────────▶ 'en' | 'he'
'en' | 'he' ──(chooses in Settings)──────────▶ 'en' | 'he'
```

A set value never changes automatically: adoption (D587) writes only while the column is null, and a change to a deck's language never touches it (FR-012).

## `decks.language` (unchanged, 054)

Read only by adoption: is the deck being joined Hebrew.

## `Me` (derived)

`readerLanguage: 'en' | 'he'` = `users.reader_language ?? 'en'` ([contract](contracts/me-reader-language.md)).

## Device value (web only, never sent as is)

`localStorage['gobbit:reader-language']` = `{ "userId": string, "language": "en" | "he", "pending": boolean }` (D589). It mirrors `me.readerLanguage` for the first render; `pending` marks a change not yet saved, re-sent only when `userId` matches the signed-in person. Sign-out removes it ([contract](contracts/reader-frame.md)).

## Copy (web)

Per surface, `<surface>-copy.ts` exports a `Record<Language, T>` where `T` is the English object's type (D492, D590). Not stored data; listed so the completeness checks (typecheck, `reader-copy.test.ts`) have a home.
