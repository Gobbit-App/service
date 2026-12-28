# Data model: Native mobile framework

No table, column or migration. The app holds constant content in one file and stores nothing. The results are a Markdown page.

## SpikeDeck

Constant content, `apps/mobile-spike/src/content/decks.ts`.

| Field | Constraint |
|-------|------------|
| `slug` | unique among the decks |
| `name` | not empty, in the deck's language |
| `language` | `Language` from `@gobbit/shared/i18n`; exactly one deck per value |
| `memberName` | not empty, invented, in the **other** language, so that every sentence with a name is mixed |
| `categories` | at least 3, so there is a first, a middle and a last one; each `{ id, name }`, `id` unique in the deck |
| `cards` | at least 2 in every category |

## SpikeLabels

The app's own words (titles, buttons, form labels, placeholders), `apps/mobile-spike/src/content/labels.ts`.

| Field | Constraint |
|-------|------------|
| `byLanguage` | `Record<Language, T>` with whole-sentence entries (the web's pattern, ADR-087), so a missing language is a type error |

It includes one sentence built around names: the member's name at the start and the deck's name at the end.

## SpikeCard

| Field | Constraint |
|-------|------------|
| `id` | unique in the deck |
| `categoryId` | one of the deck's `categories` |
| `title` | not empty |
| `type` | `text` or `table` |
| `body` | text cards only; `codePointLength` ≤ `CARD_BODY_MAX` (`@gobbit/shared/card-limits`) |
| `payload` | table cards only; valid for `tablePayloadSchema` |

### Content each deck must include

- One text card, the "rich" card, with a heading, a numbered and a bulleted list, a list that mixes Hebrew and English items, a link, underline, small and large text, and every colour of `PALETTE`.
- One table card with a Hebrew and an English column and a column of numbers.
- One paragraph in the other language.
- One card with sentences that contain a word in the other language, a phone number, a URL, brackets and the member's name at the start, in the middle and at the end, and sentences that end with a number, a URL and a question mark.

The names in card texts are plain text, as a member would type them. Only the sentence in `SpikeLabels` isolates its names, because the app builds it.

Every address uses `example.com` or `example.org`. Phone numbers come from a range reserved for fiction (such as 555-0100 to 555-0199).

## Outcome

One row of the table in `results.md`. 14 rows: every pass-bar item on every platform.

| Field | Constraint |
|-------|------------|
| `item` | FR-001 to FR-007 |
| `platform` | `android` or `ios` |
| `proposed` | `pass` or `fail`, set by whoever builds the app |
| `outcome` | `pass` or `fail`, set only by the maintainer; `open` until then |
| `evidence` | at least one link into `results/`; for FR-007 also the name of the test |
| `notes` | which hypotheses held; for a fail, the fixes tried |

`outcome` moves from `open` to `pass` or `fail`. A fail on React Native keeps its row; the Flutter check of the same screen is added under the table as its own row.
