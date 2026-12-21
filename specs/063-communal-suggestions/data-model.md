# Data model: Suggesting on communal decks

One migration, two columns. No new table, so nothing new for `apps/api/src/privacy/personal-data.ts` (a new column on a classified table needs no entry).

## Migration `0042_deck_suggestions` (0041 is 062's `custom_deck_domains`; take the next free number if another lands first)

```sql
ALTER TABLE decks ADD COLUMN suggestions_open boolean NOT NULL DEFAULT false;
ALTER TABLE decks ADD CONSTRAINT decks_suggestions_open_chk
  CHECK (NOT suggestions_open OR kind = 'communal');

ALTER TABLE ingest_jobs ADD COLUMN suggestion boolean NOT NULL DEFAULT false;
```

No new index: `ingest_jobs_sharer_deck_idx (user_id, deck_id, created_at desc)` already serves the cap count, and `ingest_jobs_user_idx` the notice read.

Down file `packages/db/migrations/down/0042_deck_suggestions.down.sql` drops the constraint and both columns.

Every existing deck and job gets `false` (FR-001, no backfill).

## `decks.suggestions_open` (D617)

| Field | Type | Rule |
|-------|------|------|
| `suggestions_open` | boolean, not null, default false | true only when `kind = 'communal'` (CHECK); changed only by owners (`decks.service.update`) |

Drizzle: `suggestionsOpen` in `packages/db/src/schema/decks.ts` next to `surveysPublic`. DTO: `deckSchema.suggestionsOpen: boolean`, `deckPatchSchema.suggestionsOpen?: boolean` (`packages/shared/src/deck.ts`), mapper `lib/mappers.ts`.

## `ingest_jobs.suggestion` (D620)

| Field | Type | Rule |
|-------|------|------|
| `suggestion` | boolean, not null, default false | set true only by the suggest branch of `ingest.service.submit` (D619); never changed afterwards |

The per-deck cap (D621) reads `count(*)` and `min(created_at)` (for `Retry-After`) `WHERE suggestion AND user_id = $1 AND deck_id = $2 AND created_at > now() - interval '24 hours'` on the existing sharer-deck index. The publish-notice read (D626) filters one person's rows (`ingest_jobs_user_idx`) by `suggestion`, `status = 'published'` and `reviewed_at`.

## States a suggester sees

Unchanged from "Your shares" (`STATE_BY_STATUS`): processing → waiting for review (held, including duplicates, with no matched card) → published | not added (discarded) | failed. A suggestion's job never takes the auto-publish path.

## Derived, not stored

- **Publish notice** (D626): `published` jobs with `suggestion` reviewed in the last 14 days, on decks the person is still a member of. No row is written, and it ages out with no sweep.
- **Can suggest** (D618): `canSuggest(role, deck)` from the role and the deck's `kind` and `suggestionsOpen`.

## Account closing and leaving (060, unchanged)

`ingest_jobs.user_id` is set null when the account is erased, as today, so an erased suggester's waiting suggestions stay in review with no sender. A departed member's jobs stay; the derived notice and the list are read only for decks the person still belongs to.
