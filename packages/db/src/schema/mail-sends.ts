import { check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';

/** One row per mail attempt, for the provider-cap gauges. No recipient, hash, subject or user id. */
export const mailSends = pgTable(
  'mail_sends',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    outcome: text().notNull(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    index('mail_sends_created_idx').on(t.createdAt.desc()),
    check(
      'mail_sends_kind_check',
      sql`${t.kind} IN ('sign_in', 'invite', 'waitlist', 'reminder', 'other')`,
    ),
    check('mail_sends_outcome_check', sql`${t.outcome} IN ('sent', 'failed', 'quota')`),
  ],
);
