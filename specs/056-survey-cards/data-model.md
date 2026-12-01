# Data model: Survey cards (056)

**Migration**: `0032_surveys`, plus a hand-written `down/0032_surveys.down.sql`.

- The latest migration on main is `0031_membership_welcome`. Open PR #197 (055) adds no migration.
- Compare the new enum value as text inside the migration (`type::text = 'survey'`): a value added
  by `ALTER TYPE … ADD VALUE` can't be used in the same transaction.

## Enums

| Enum | Change |
|------|--------|
| `item_type` | add `survey` (`packages/shared/src/enums.ts` `itemTypes`; `enums.test.ts` keeps the DB and shared lists in step) |
| `ingest_jobs_auto_publish_chk` | add the outcome `held_survey` (D529) |

Non-DB lists in `@gobbit/shared`:

- `itemEventFields` gains `answers`, `choices`, `anonymous`, `deadline`, `results` and `visitors` (D527).
- `coverItemTypes` gains `survey`.
- `PERMISSION_MATRIX` gains `survey.manage: ['owner', 'maintainer']` (D520).

## `items.payload` for `type = 'survey'` (D518, D521)

The strict Zod schema is `surveyPayloadSchema` in `packages/shared/src/surveys/schema.ts`, registered
as `payloadSchemas.survey`. The question is `items.title` (required for surveys; the service refuses
an empty title). The description is `items.body` (the normal rich-text body).

| Field | Type | Rules |
|-------|------|-------|
| `answers` | `string[]` | `SURVEY_ANSWERS_MIN`–`SURVEY_ANSWERS_MAX` entries (2–10). Each is trimmed and 1–`SURVEY_ANSWER_MAX` (100) code points. Unique ignoring case. Plain text |
| `multi` | boolean | default false |
| `allowOther` | boolean | default false |
| `deadline` | string \| null | an ISO instant with offset. In the future and ≤ `SURVEY_DEADLINE_MAX_DAYS` ahead, checked when set or changed |
| `noDeadline` | boolean | default false; true ⇒ `deadline = null` and `resultsOpen = true` |
| `resultsOpen` | boolean | default false |
| `anonymous` | boolean | default true |
| `showToVisitors` | boolean | default false; kept even while the deck flag is off |

**Status rule**: once the survey is published or archived, exactly one of `deadline` or `noDeadline`
holds. A proposal may have neither (FR-029).

**Locks once `survey_responses` has a row for the item** (service, under the item row lock, D519):

- `answers`, `multi`, `allowOther`, `anonymous` and `noDeadline` can't change.
- `deadline` can only move later, and only while it is still in the future.
- `resultsOpen` can only go from false to true.

**DB CHECKs** (constitution III; they use the shared caps, not the env values):

- `items_survey_payload_chk`, for `type::text = 'survey'`:
  - `answers` is an array with `jsonb_array_length` between 2 and 10;
  - `multi`, `allowOther`, `noDeadline`, `resultsOpen`, `anonymous` and `showToVisitors` are
    booleans;
  - `NOT noDeadline OR (resultsOpen AND deadline IS NULL)`.
- `items_survey_deadline_chk`:
  `type::text <> 'survey' OR status = 'proposed' OR ((payload->>'deadline') IS NOT NULL) <> (payload->>'noDeadline')::boolean`.
- `items_cover_chk` gains `'survey'` in its type list.

## `survey_responses` (new, D519)

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid PK | `gen_random_uuid()` |
| `item_id` | uuid NOT NULL | FK `items` ON DELETE CASCADE (prune removes responses with the card) |
| `user_id` | uuid NULL | FK `users` ON DELETE SET NULL. Not a membership, so rejoining can't answer again |
| `choices` | smallint[] NOT NULL | answer indexes, sorted and distinct (service); `'{}'` when the response is Other only |
| `other` | text NULL | trimmed plain text |
| `created_at` | timestamptz(3) NOT NULL | default `now()` |

**Constraints and indexes**:

- `survey_responses_once_uq` UNIQUE `(item_id, user_id)`. The second of two concurrent responses
  gets a unique violation, which is mapped to 409 `survey-already-answered`.
- `survey_responses_other_chk`: `other IS NULL OR char_length(other) BETWEEN 1 AND 200`.
- `survey_responses_some_chk`: `cardinality(choices) > 0 OR other IS NOT NULL`.
- `survey_responses_index_chk`: `choices <@ ARRAY[0,1,2,3,4,5,6,7,8,9]::smallint[]`.
- The unique index serves the per-item group queries (`item_id` leads).

**Writes**: insert only. There is no update or delete route (responses are final). Rows go away only
through the cascades.

**Reads** (repository `surveys.repo`):

- `statesFor(userId, itemIds)`: one grouped query for counts per answer index (via `unnest`), the
  Other count, the total, and the caller's own row.
- `resultsDetail(itemId)`:
  - Other texts, ordered by `other`;
  - on named surveys only, `user_id` per answer and per Other text, joined to `users.username`
    with `deleted_at IS NULL`.
- `hasResponses(itemId)`: an `EXISTS` query used by the lock checks.

## `decks.surveys_public` (new column, D525)

| Column | Type | Notes |
|--------|------|-------|
| `surveys_public` | boolean NOT NULL DEFAULT false | owner-only through `PATCH /decks/{id}` (`surveysPublic`) |

- CHECK `decks_surveys_public_chk`: `NOT surveys_public OR kind = 'communal'`.
- `toDeckDto` adds `surveysPublic`.

## Search text (D526)

`item_search_text(t, title, body, payload, entities)` is re-created from its latest definition (`0025_media_cards.sql`), with:

```sql
WHEN 'survey' THEN jsonb_build_object('answers', payload->'answers')
```

Responses are never in it.

## Visitor predicate (D525)

`itemRevealedWhere(null)` adds:

```sql
items.type::text <> 'survey' OR (items.payload->>'showToVisitors' = 'true' AND EXISTS (
  SELECT 1 FROM decks d WHERE d.id = items.deck_id AND d.kind = 'communal' AND d.surveys_public))
```

`shareMode()` (`apps/api/src/share/mode.ts`, used by `/s/{itemId}` and OG images) applies the same
rule from `ShareSubject` fields: `deckKind`, `surveysPublic` and `showToVisitors`.

## State and lifecycle

```text
proposed ──publish (needs deadline XOR noDeadline, deadline not past)──▶ published
published ──archive──▶ archived ──restore──▶ published
any ──delete──▶ deleted (deleted_at) ──undelete ≤ 30 days──▶ previous status
deleted ──prune──▶ gone (survey_responses cascade)

open  = published AND not deleted AND (noDeadline OR deadline > now())
results visible = canManage OR resultsOpen OR (deadline IS NOT NULL AND deadline <= now())
```

## Down file

`down/0032_surveys.down.sql` runs these steps in order:

1. A guard that refuses while any `items.type::text = 'survey'` row exists.
2. Drop `survey_responses`.
3. Drop `decks.surveys_public` and its CHECK.
4. Drop the two survey CHECKs.
5. Restore the previous `items_cover_chk` and `ingest_jobs_auto_publish_chk`.
6. Restore the previous `item_search_text`.

The enum value stays, because Postgres can't drop it. The round trip is covered in
`migrations.int.test.ts`.
