import { pgTable, uuid, text, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { users } from './users';
import { deckInviteLinks } from './deck-invite-links';

/** 058: one Google account (`sub`) linked to one user; no profile data or tokens stored. */
export const googleIdentities = pgTable('google_identities', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid()
    .notNull()
    .unique('google_identities_user_uq')
    .references(() => users.id, { onDelete: 'cascade' }),
  subject: text().notNull().unique('google_identities_subject_uq'),
  createdAt: tstz().notNull().defaultNow(),
});

/** 058: one single-use trip to Google and back; state is derived from the timestamps. */
export const googleSignIns = pgTable(
  'google_sign_ins',
  {
    id: uuid().primaryKey().defaultRandom(),
    stateHash: text().notNull().unique('google_sign_ins_state_hash_uq'),
    nonce: text().notNull(),
    codeVerifier: text().notNull(),
    next: text(),
    inviteLinkId: uuid().references(() => deckInviteLinks.id, { onDelete: 'set null' }),
    expiresAt: tstz().notNull(),
    usedAt: tstz(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    index('google_sign_ins_expires_idx').on(t.expiresAt),
    check(
      'google_sign_ins_used_after_created',
      sql`${t.usedAt} is null or ${t.usedAt} >= ${t.createdAt}`,
    ),
  ],
);
