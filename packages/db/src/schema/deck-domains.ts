import { check, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { decks } from './decks';
import { users } from './users';

export const deckDomainStatuses = ['pending', 'active', 'failed'] as const;
export const deckDomainStatusEnum = pgEnum('deck_domain_status', deckDomainStatuses);

/** 062: one custom hostname per deck; the hostname index is the only per-request host lookup (D597). */
export const deckDomains = pgTable(
  'deck_domains',
  {
    id: uuid().primaryKey().defaultRandom(),
    deckId: uuid()
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    hostname: text().notNull(),
    status: deckDomainStatusEnum().notNull().default('pending'),
    providerId: text().notNull(),
    assignedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    checkedAt: tstz(),
    statusChangedAt: tstz().notNull().defaultNow(),
    createdAt: tstz().notNull().defaultNow(),
    updatedAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    unique('deck_domains_deck_id_uq').on(t.deckId),
    unique('deck_domains_hostname_uq').on(t.hostname),
    check('deck_domains_hostname_lower', sql`${t.hostname} = lower(${t.hostname})`),
  ],
);
