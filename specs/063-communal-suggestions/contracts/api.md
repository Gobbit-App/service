# API contract: Suggesting on communal decks

Schemas live in `@gobbit/shared`; `pnpm api:openapi` regenerates `@gobbit/api-client`. Errors are `application/problem+json`. Only the deltas are listed.

## Deck DTO and `PATCH /decks/{id}` (D617)

- `Deck.suggestionsOpen: boolean`, sent to every member.
- `DeckPatch.suggestionsOpen?: boolean` (`.strict()` schema).

| Caller / deck | Answer | Event |
|---------------|--------|-------|
| owner (account owner or co-owner), communal | 200, flag saved | `deck.suggestions` changed · `{ from, enabled }` |
| maintainer (has `deck.update`), any deck | 403 `/problems/owner-required` | `deck.suggestions` refused · `not_owner` |
| owner, shared or personal deck | 422 `/problems/suggestions-communal-only` | `deck.suggestions` refused · `not_communal` |
| editor / reader | 403 `forbidden('deck.update')`, as today | none (existing `deck.update` path) |
| non-member | 404, as today | none |

The DB CHECK `decks_suggestions_open_chk` refuses the flag on a non-communal deck even if the service check is bypassed.

## `POST /ingest` (D619, D621)

Request unchanged (multipart or JSON; `deckId`, text, url, images, `smartShare`). The suggest branch runs only for a caller who is a **member** of the deck **without** `item.create`:

| Case | Answer | `ingest.suggestion` |
|------|--------|---------------------|
| reader, session, channel `pwa`/`paste`, communal, `suggestionsOpen`, under caps | 202 `{ job }`, job queued with `suggestion = true` | accepted |
| reader via `ing_` token (unbound, `deckId` in body) or email-in | 403 `forbidden('item.create', 'reader')` (unchanged) | refused · `token_or_email` |
| reader on a shared deck | 403 `forbidden('item.create', 'reader')` (unchanged) | refused · `not_communal` |
| reader, communal, `suggestionsOpen = false` | 403 `/problems/suggestions-closed` | refused · `suggestions_closed` |
| reader, ≥ `SUGGESTION_DAILY_CAP` suggestions to this deck in 24 h | 429 `/problems/suggestion-limit`, `Retry-After` | refused · `daily_limit` |
| reader, over the existing per-person caps | 429 as today | refused · `user_cap` |
| editor / maintainer / owner | unchanged | none |
| non-member | 404, unchanged | none |

Event fields: `requestId`, `deckId`, `userId`, `jobId` (accepted only). No text, URL or address.

## `GET /decks/{id}/shares` (D623, D624)

Same shape. Changes for every caller:

- `item` is non-null only when the caller can read the result card now (published, a visible category for their role, revealed). Otherwise `item: null` and `preview.title` = the title the share came with (`raw.title`) or null.
- `canRetry` is false for a `suggestion` job when the caller lacks `item.create` on the deck. `POST /shares/{id}/retry` still requires `item.create`.

## `GET /ingest/{id}` (D623)

Same shape. For the sharer without `item.publish` on the deck: `dedup` is null, and `resultItemId` is set only when the caller can read that card now (same rule as `item` above), else null. Publishers see the job unchanged.

## Review list `GET /decks/{id}/review` (D625)

The job summary on each proposal gains `suggestion: boolean`. Publish (`POST /items/{id}/publish`, bulk publish), merge and discard are unchanged. After commit, for a suggestion:

- `review.suggestion` · `published` | `merged` | `discarded` · `{ requestId, deckId, itemId, jobId, reviewerId }`
- on `published` / `merged` only: `suggestion.notice` · `created`, or `skipped` · `not_member` | `account_closed` · `{ requestId, deckId, jobId, userId }`

## `GET /me/pending` (D626)

New section; the existing ones are unchanged, and the bell keeps counting `items` only.

```ts
publishedSuggestionSchema = z.object({
  kind: z.literal('suggestion'),
  jobId: z.uuid(),
  itemId: z.uuid().nullable(), // null unless the caller can read the card now
  title: z.string().nullable(), // card title when readable, else the share's own title
  deck: z.object({ slug: z.string(), name: z.string() }),
  reviewedAt: z.string(),
});
pendingListSchema.extend({ published: z.array(publishedSuggestionSchema) });
```

Rows: the caller's jobs with `suggestion`, status `published`, `reviewed_at` within `SUGGESTION_NOTICE_DAYS` (14), on decks they are a member of now; newest first; at most `PENDING_LIST_MAX`.

## Shared helpers

- `@gobbit/shared/authz`: `canSuggest(role: MemberRole | null, deck: { kind: DeckKind; suggestionsOpen: boolean }): boolean` (D618).
- `@gobbit/shared/ingest`: `SUGGESTION_DAILY_CAP = 5`, `SUGGESTION_NOTICE_DAYS = 14`.

## Unchanged (FR-017)

Ingest token routes (a deck-bound token still needs `item.create`), email-in, import, `proposeDirect`, review permissions, public routes and pages (suggestions are proposals and never public), search and Ask filters (proposals are visible only to publishers and their creator, D96).
