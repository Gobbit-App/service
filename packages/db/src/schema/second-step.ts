import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  customType,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { tstz } from './common';
import { users } from './users';
import { sessions } from './sessions';
import { deckDomains } from './deck-domains';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

/** 072: one authenticator app per person; it counts as a method once confirmed. */
export const authenticatorApps = pgTable(
  'authenticator_apps',
  {
    userId: userId().primaryKey(),
    /** D723: sealed key; never logged, never exported. */
    keySealed: text().notNull(),
    confirmedAt: tstz(),
    lastStep: bigint({ mode: 'number' }),
    wrongInARow: integer().notNull().default(0),
    lastUsedAt: tstz(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    check(
      'authenticator_apps_confirmed_last_step',
      sql`${t.confirmedAt} is null or ${t.lastStep} is not null`,
    ),
    check('authenticator_apps_wrong_in_a_row', sql`${t.wrongInARow} between 0 and 50`),
  ],
);

export const passkeys = pgTable(
  'passkeys',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userId(),
    credentialId: text().notNull().unique(),
    publicKey: bytea().notNull(),
    signCount: bigint({ mode: 'number' }).notNull().default(0),
    transports: text().array().notNull().default([]),
    lastUsedAt: tstz(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    index('passkeys_user_id_idx').on(t.userId),
    check('passkeys_credential_id_len', sql`char_length(${t.credentialId}) between 1 and 1400`),
    check('passkeys_sign_count', sql`${t.signCount} >= 0`),
  ],
);

export const recoveryCodes = pgTable(
  'recovery_codes',
  {
    userId: userId(),
    codeHash: text().notNull(),
    usedAt: tstz(),
    createdAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.codeHash] }),
    check('recovery_codes_code_hash_sha256', sql`${t.codeHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/** One pending passkey prompt per session; a new one replaces it. */
export const passkeyChallenges = pgTable(
  'passkey_challenges',
  {
    sessionId: uuid()
      .primaryKey()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    purpose: text({ enum: ['setup', 'verify'] }).notNull(),
    challenge: text().notNull(),
    expiresAt: tstz().notNull(),
  },
  (t) => [check('passkey_challenges_purpose', sql`${t.purpose} in ('setup', 'verify')`)],
);

/** D733: one row per browser and address where "Remember this device" was ticked. */
export const rememberedDevices = pgTable(
  'remembered_devices',
  {
    tokenHash: text().primaryKey(),
    userId: userId(),
    /** Null = the main address, as in `sessions`. */
    domainId: uuid().references(() => deckDomains.id, { onDelete: 'cascade' }),
    passedAt: tstz().notNull(),
    expiresAt: tstz().notNull(),
  },
  (t) => [
    index('remembered_devices_user_id_idx').on(t.userId),
    index('remembered_devices_domain_id_idx').on(t.domainId),
    check('remembered_devices_token_hash_sha256', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
