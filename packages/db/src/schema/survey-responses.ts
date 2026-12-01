import { check, pgTable, smallint, text, unique, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { items } from './items';
import { users } from './users';

/** D519: one row per member's answer to a survey card; `user_id` is nulled when the member is deleted. */
export const surveyResponses = pgTable(
  'survey_responses',
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    choices: smallint().array().notNull(),
    other: text(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    unique('survey_responses_once_uq').on(t.itemId, t.userId),
    check(
      'survey_responses_other_chk',
      sql`${t.other} IS NULL OR char_length(${t.other}) BETWEEN 1 AND 200`,
    ),
    check(
      'survey_responses_some_chk',
      sql`cardinality(${t.choices}) > 0 OR ${t.other} IS NOT NULL`,
    ),
    check(
      'survey_responses_index_chk',
      sql`${t.choices} <@ ARRAY[0,1,2,3,4,5,6,7,8,9]::smallint[]`,
    ),
  ],
);
