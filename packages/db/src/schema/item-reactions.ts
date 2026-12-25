import { index, pgEnum, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { REACTION_KINDS } from '@gobbit/shared/reactions';
import { tstz } from './common';
import { items } from './items';
import { users } from './users';

export const reactionKindEnum = pgEnum('reaction_kind', REACTION_KINDS);

/** 066: one member's reaction of one kind to one card. */
export const itemReactions = pgTable(
  'item_reactions',
  {
    itemId: uuid()
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: reactionKindEnum().notNull(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.userId, t.kind] }),
    index('item_reactions_user_idx').on(t.userId),
  ],
);
