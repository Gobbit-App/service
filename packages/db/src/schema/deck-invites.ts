import { pgTable, uuid, text, boolean, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { memberRoleEnum, tstz } from './common';
import { decks } from './decks';
import { users } from './users';
import { memberships } from './memberships';

/** D503: an invite to an address with no account; state is derived from the timestamps. */
export const deckInvites = pgTable(
  'deck_invites',
  {
    id: uuid().primaryKey().defaultRandom(),
    deckId: uuid()
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    email: text().notNull(),
    role: memberRoleEnum().notNull(),
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    invitedByEmail: boolean().notNull().default(false),
    invitedAt: tstz().notNull().defaultNow(),
    expiresAt: tstz().notNull(),
    convertedAt: tstz(),
    membershipId: uuid().references(() => memberships.id, { onDelete: 'set null' }),
    cancelledAt: tstz(),
    cancelledBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: tstz().notNull().defaultNow(),
    updatedAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('deck_invites_deck_email_live_uq')
      .on(t.deckId, t.email)
      .where(sql`converted_at is null and cancelled_at is null`),
    index('deck_invites_email_live_idx')
      .on(t.email)
      .where(sql`converted_at is null and cancelled_at is null`),
    check('deck_invites_email_lower', sql`${t.email} = lower(${t.email})`),
    check('deck_invites_closed_once', sql`${t.convertedAt} is null or ${t.cancelledAt} is null`),
  ],
);
