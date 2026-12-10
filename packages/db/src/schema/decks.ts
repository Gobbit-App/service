import { pgTable, uuid, text, boolean, check, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { deckKindEnum, timestamps, tstz } from './common';
import { accounts } from './accounts';

export const decks = pgTable(
  'decks',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: deckKindEnum().notNull(),
    slug: text().notNull(),
    name: text().notNull(),
    /** D577: null while the deck waits for a new owner (`ownerWaitingSince` set). */
    ownerAccountId: uuid().references(() => accounts.id, { onDelete: 'cascade' }),
    ownerWaitingSince: tstz(),
    isPublic: boolean().notNull().default(false),
    isDefault: boolean().notNull().default(false), // personal-deck
    /** D192: publishers' shares skip review when they pass the reviewer's checks. */
    autoPublishShares: boolean().notNull().default(false),
    /** D490: the deck's chrome language. */
    language: text().notNull().default('en'),
    /** D525: communal decks only; lets survey cards show on public surfaces. */
    surveysPublic: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('decks_slug_active_uq')
      .on(t.slug)
      .where(sql`deleted_at is null`),
    uniqueIndex('decks_default_per_account_uq')
      .on(t.ownerAccountId)
      .where(sql`is_default AND deleted_at IS NULL`), // personal-deck
    check('decks_default_is_personal', sql`(NOT ${t.isDefault} OR ${t.kind} = 'personal')`), // personal-deck
    check('decks_slug_not_reserved', sql`${t.slug} <> 'me'`), // personal-deck
    check('decks_language_known', sql`${t.language} IN ('en', 'he')`),
    check('decks_personal_language', sql`(${t.kind} <> 'personal' OR ${t.language} = 'en')`),
    check('decks_surveys_public_chk', sql`(NOT ${t.surveysPublic} OR ${t.kind} = 'communal')`),
  ],
);
