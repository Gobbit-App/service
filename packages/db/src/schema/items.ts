import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
  varchar,
  vector,
} from 'drizzle-orm/pg-core';
import { getTableColumns, sql } from 'drizzle-orm';
import {
  CARD_BODY_MAX,
  ENTITIES_MAX_BYTES,
  PAYLOAD_DB_BACKSTOP_BYTES,
  EMBEDDING_DIMS,
  MEDIA_GALLERY_MAX,
  type Entities,
} from '@gobbit/shared';
import type { CardCover } from '@gobbit/shared/card-cover';
import { EVENT_LOCATION_MAX, EVENT_NOTIFY_TIMES_MAX } from '@gobbit/shared/event-constants';
import { itemStatusEnum, itemTypeEnum, sourceKindEnum, timestamps, tstz } from './common';
import { users } from './users';
import { decks } from './decks';

export const items = pgTable(
  'items',
  {
    id: uuid().primaryKey().defaultRandom(),
    deckId: uuid()
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    type: itemTypeEnum().notNull(),
    status: itemStatusEnum().notNull().default('published'),
    title: varchar({ length: 120 }).notNull(),
    body: text().notNull().default(''),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    sourceUrl: text(),
    sourceKind: sourceKindEnum().notNull().default('manual'),
    verifiedAt: tstz(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** D97: extracted facts (phones, addresses, …); part of search_text. */
    entities: jsonb().$type<Entities>().notNull().default({}),
    ...timestamps,
    // D69/D70/D97: normalized title + body + payload strings + entities; item_search_text() in 0009_ingest.
    searchText: text()
      .notNull()
      .generatedAlwaysAs(sql`item_search_text("type", "title", "body", "payload", "entities")`),
    // D74: written only by the embed-item job.
    embedding: vector({ dimensions: EMBEDDING_DIMS }),
    embeddingModel: text(),
    embeddedHash: text(),
    embeddedAt: tstz(),
    /** D291: reminders only — deadline minus show-before; set by trigger `items_reminder_sync`. */
    revealAt: tstz(),
    /** D406: optional cover image of a text/reminder/event/table/calc card (044); null = none. */
    cover: jsonb().$type<CardCover | null>(),
    /** D687: not in the `items_set_updated_at` column list, so a mark never reads as an edit. */
    lastCheckedAt: tstz(),
  },
  (t) => [
    unique('items_id_deck_uq').on(t.id, t.deckId),
    index('items_list_idx').on(t.deckId, t.status, t.createdAt.desc(), t.id.desc()),
    // D132: the deleted listing (per deck, newest first) and the weekly purge.
    index('items_deleted_idx')
      .on(t.deckId, t.deletedAt.desc(), t.id.desc())
      .where(sql`${t.deletedAt} IS NOT NULL`),
    // D292: hidden reminders per deck (the Upcoming list and the reveal test).
    index('items_reveal_idx')
      .on(t.deckId, t.revealAt)
      .where(sql`${t.revealAt} IS NOT NULL`),
    // D291: only reminders have a reveal time (text compare: the enum value is new in 0021).
    check('items_reveal_at_chk', sql`(${t.type}::text = 'reminder') = (${t.revealAt} IS NOT NULL)`),
    // D356: the event payload backstop (text compare: the enum value is new in 0022).
    check(
      'items_event_payload_chk',
      sql`${t.type}::text <> 'event' OR coalesce(jsonb_typeof(${t.payload}->'allDay') = 'boolean' AND jsonb_typeof(${t.payload}->'start') = 'string' AND jsonb_typeof(${t.payload}->'timeZone') = 'string' AND (NOT ${t.payload} ? 'location' OR char_length(${t.payload}->>'location') <= ${sql.raw(String(EVENT_LOCATION_MAX))}) AND jsonb_typeof(${t.payload}#>'{notify,before}') = 'array' AND jsonb_array_length(${t.payload}#>'{notify,before}') <= ${sql.raw(String(EVENT_NOTIFY_TIMES_MAX))}, false)`,
    ),
    // D515: survey payload backstop (text compare: the enum value is new in 0033).
    check(
      'items_survey_payload_chk',
      sql`${t.type}::text <> 'survey' OR coalesce(jsonb_typeof(${t.payload}->'answers') = 'array' AND jsonb_array_length(${t.payload}->'answers') BETWEEN 2 AND 10 AND jsonb_typeof(${t.payload}->'multi') = 'boolean' AND jsonb_typeof(${t.payload}->'allowOther') = 'boolean' AND jsonb_typeof(${t.payload}->'noDeadline') = 'boolean' AND jsonb_typeof(${t.payload}->'resultsOpen') = 'boolean' AND jsonb_typeof(${t.payload}->'anonymous') = 'boolean' AND jsonb_typeof(${t.payload}->'showToVisitors') = 'boolean' AND (NOT (${t.payload}->>'noDeadline')::boolean OR ((${t.payload}->>'resultsOpen')::boolean AND (${t.payload}->>'deadline') IS NULL)), false)`,
    ),
    check(
      'items_survey_deadline_chk',
      sql`${t.type}::text <> 'survey' OR ${t.status} = 'proposed' OR ((${t.payload}->>'deadline') IS NOT NULL) <> (${t.payload}->>'noDeadline')::boolean`,
    ),
    // D386 (045): every media card names the kind of file it holds.
    check(
      'items_media_kind_check',
      sql`${t.type}::text <> 'media' OR coalesce(${t.payload}->>'kind' IN ('image', 'pdf', 'audio', 'video'), false)`,
    ),
    // D398: a photo card is a gallery of 1..MEDIA_GALLERY_MAX photos, each with a publicId; the
    // other kinds hold one file. Raising the gallery size is a migration.
    check(
      'items_media_files_check',
      sql`${t.type}::text <> 'media' OR coalesce(CASE ${t.payload}->>'kind' WHEN 'image' THEN jsonb_typeof(${t.payload}->'images') = 'array' AND jsonb_array_length(${t.payload}->'images') BETWEEN 1 AND ${sql.raw(String(MEDIA_GALLERY_MAX))} AND NOT jsonb_path_exists(${t.payload}, '$.images[*] ? (!(exists(@.publicId)) || @.publicId == "")') ELSE coalesce(${t.payload}->>'publicId', '') <> '' END, false)`,
    ),
    // 044: a cover only on the types without their own image; shape backstop (type is text: enum compare).
    check(
      'items_cover_chk',
      sql`${t.cover} IS NULL OR (${t.type}::text IN ('text','reminder','event','table','calc','survey') AND jsonb_typeof(${t.cover}) = 'object' AND ${t.cover} ? 'publicId' AND jsonb_typeof(${t.cover}->'publicId') = 'string' AND char_length(${t.cover}->>'publicId') BETWEEN 1 AND 255 AND (NOT ${t.cover} ? 'width' OR jsonb_typeof(${t.cover}->'width') = 'number') AND (NOT ${t.cover} ? 'height' OR jsonb_typeof(${t.cover}->'height') = 'number'))`,
    ),
    index('items_cover_public_id_idx')
      .on(sql`(${t.cover}->>'publicId')`)
      .where(sql`${t.cover} IS NOT NULL`),
    index('items_search_trgm_idx').using('gin', t.searchText.op('gin_trgm_ops')),
    index('items_embedding_hnsw_idx')
      .using('hnsw', t.embedding.op('vector_cosine_ops'))
      .with({ m: 16, ef_construction: 64 }),
    check('items_body_len_chk', sql`char_length(${t.body}) <= ${sql.raw(String(CARD_BODY_MAX))}`), // card-limits
    check(
      'items_payload_size_chk',
      sql`octet_length(${t.payload}::text) <= ${sql.raw(String(PAYLOAD_DB_BACKSTOP_BYTES))}`,
    ), // card-limits
    check('items_payload_object_chk', sql`jsonb_typeof(${t.payload}) = 'object'`), // card-limits
    check(
      'items_entities_chk',
      sql`jsonb_typeof(${t.entities}) = 'object' AND octet_length(${t.entities}::text) <= ${sql.raw(String(ENTITIES_MAX_BYTES))}`,
    ),
  ],
);

/** Every column except the 1536-float embedding, which only the search and embedding code read (D74). */
const { embedding: _embedding, ...itemReadColumnsAll } = getTableColumns(items);
export const itemColumns = itemReadColumnsAll;
