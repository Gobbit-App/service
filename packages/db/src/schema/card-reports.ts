import {
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { REPORT_NOTE_MAX, REPORT_REASONS, REPORT_STATES } from '@gobbit/shared/reports';
import { tstz } from './common';
import { decks } from './decks';
import { items } from './items';
import { users } from './users';

export const cardReportReasonEnum = pgEnum('card_report_reason', REPORT_REASONS);
export const cardReportStateEnum = pgEnum('card_report_state', REPORT_STATES);

/** 064: problem reports on cards; `deck_id` is always the card's deck (cards never move). */
export const cardReports = pgTable(
  'card_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    deckId: uuid()
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    itemId: uuid()
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    reporterUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    fromVisitor: boolean().notNull().default(false),
    reason: cardReportReasonEnum().notNull(),
    note: text(),
    state: cardReportStateEnum().notNull().default('open'),
    closedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    closedAt: tstz(),
    createdAt: tstz().notNull().defaultNow(),
    updatedAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    check(
      'card_reports_note_len_chk',
      sql`${t.note} IS NULL OR char_length(${t.note}) <= ${sql.raw(String(REPORT_NOTE_MAX))}`,
    ),
    check('card_reports_other_note_chk', sql`${t.reason} <> 'other' OR ${t.note} IS NOT NULL`),
    check('card_reports_visitor_chk', sql`NOT ${t.fromVisitor} OR ${t.reporterUserId} IS NULL`),
    check('card_reports_closed_chk', sql`(${t.state} = 'open') = (${t.closedAt} IS NULL)`),
    uniqueIndex('card_reports_open_member_uq')
      .on(t.itemId, t.reporterUserId)
      .where(sql`${t.state} = 'open' AND ${t.reporterUserId} IS NOT NULL`),
    index('card_reports_deck_open_idx')
      .on(t.deckId, t.itemId)
      .where(sql`${t.state} = 'open'`),
    index('card_reports_item_open_idx')
      .on(t.itemId)
      .where(sql`${t.state} = 'open'`),
    index('card_reports_reporter_idx').on(t.reporterUserId, t.createdAt),
    index('card_reports_visitor_deck_idx')
      .on(t.deckId, t.createdAt)
      .where(sql`${t.fromVisitor}`),
    index('card_reports_closed_idx')
      .on(t.closedAt)
      .where(sql`${t.state} <> 'open'`),
  ],
);
