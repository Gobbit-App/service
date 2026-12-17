import { check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { decks } from './decks';
import { deckDomainStatusEnum } from './deck-domains';
import { users } from './users';

/** 062: append-only audit of every domain change; outlives the domain row, ids and public DNS only. */
export const deckDomainChanges = pgTable(
  'deck_domain_changes',
  {
    id: uuid().primaryKey().defaultRandom(),
    deckId: uuid().references(() => decks.id, { onDelete: 'set null' }),
    domainId: uuid(),
    hostname: text().notNull(),
    fromStatus: deckDomainStatusEnum(),
    toStatus: deckDomainStatusEnum(),
    providerId: text().notNull(),
    reason: text().notNull(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    sessionsEnded: integer().notNull().default(0),
    linksExpired: integer().notNull().default(0),
    inviteLinksRevoked: integer().notNull().default(0),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    index('deck_domain_changes_deck_idx').on(t.deckId, t.createdAt),
    check(
      'deck_domain_changes_reason_chk',
      sql`${t.reason} IN ('assigned', 'activated', 'failed', 'restored', 'removed', 'deck_deleted')`,
    ),
  ],
);
