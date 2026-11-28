# Data model: Hebrew chrome, part 1

## `decks.language` (D490)

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `language` | `text` | not null | `'en'` | The deck's chrome language. Changed only by owners (D491). |

**Constraints** (migration `0032_deck_language`):

- `decks_language_known`: `CHECK (language IN ('en', 'he'))`
- `decks_personal_language`: `CHECK (kind <> 'personal' OR language = 'en')`

**Down file** (`migrations/down/0032_deck_language.sql`) drops both constraints and the column.

**Existing rows**: they take the default (`'en'`), with no backfill. PostgreSQL 17 stores a constant default without a table rewrite.

**Drizzle**: `language: text().notNull().default('en')` plus the two `check(...)` entries in `packages/db/src/schema/decks.ts`. The `DeckRow` type picks it up.

**Validation**: `deckLanguageSchema = z.enum(['en', 'he'])` in `@gobbit/shared` (`schemas/deck.ts`). `Language` in `@gobbit/shared/i18n` is the same union: the schema is built from `LANGUAGES`.

**State**: no state machine. Any owner may switch `en ↔ he` at any time. The change takes effect on the next render of every deck-bound surface (FR-005). Mails already sent stay as they were.

## No other storage

- Copy is static code (`contracts/copy.md`).
- The invite preview and the sign-in mail read `decks.language` through the link's deck.
- No per-person language (part 2).
