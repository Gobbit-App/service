import { check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { accountDeletions } from './account-deletions';
import { decks } from './decks';
import { users } from './users';

/** Append-only audit of every deck owner change; ids only, so it outlives the deck and the people. */
export const deckOwnerChanges = pgTable(
  'deck_owner_changes',
  {
    id: uuid().primaryKey().defaultRandom(),
    deckId: uuid().references(() => decks.id, { onDelete: 'set null' }),
    fromUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    toUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    actorUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    reason: text().notNull(),
    deletionId: uuid().references(() => accountDeletions.id, { onDelete: 'set null' }),
    requestId: text(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    index('deck_owner_changes_deck_idx').on(t.deckId, t.createdAt),
    check(
      'deck_owner_changes_reason_chk',
      sql`${t.reason} IN ('owner', 'deletion_default', 'deletion_choice', 'admin', 'waiting')`,
    ),
  ],
);
