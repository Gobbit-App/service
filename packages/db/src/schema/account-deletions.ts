import { check, index, pgTable, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { users } from './users';

/** One row per confirmed account deletion; no identifying data, so it outlives the erasure. */
export const accountDeletions = pgTable(
  'account_deletions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    closedAt: tstz().notNull().defaultNow(),
    eraseAfter: tstz().notNull(),
    undoTokenHash: text().unique(),
    undoneAt: tstz(),
    erasingAt: tstz(),
    erasedAt: tstz(),
    decksHandedOver: smallint().notNull().default(0),
    decksWaiting: smallint().notNull().default(0),
    decksRemoved: smallint().notNull().default(0),
  },
  (t) => [
    index('account_deletions_due_idx')
      .on(t.eraseAfter)
      .where(sql`${t.undoneAt} IS NULL AND ${t.erasedAt} IS NULL`),
    check('account_deletions_window_chk', sql`${t.eraseAfter} > ${t.closedAt}`),
    check(
      'account_deletions_end_chk',
      sql`${t.undoneAt} IS NULL OR (${t.erasingAt} IS NULL AND ${t.erasedAt} IS NULL)`,
    ),
  ],
);
