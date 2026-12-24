import { check, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tstz } from './common';
import { users } from './users';

/** 065: at most one password per person; only the Argon2id string is ever stored (D649). */
export const passwordCredentials = pgTable(
  'password_credentials',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    passwordHash: text().notNull(),
    createdAt: tstz().notNull().defaultNow(),
    updatedAt: tstz().notNull().defaultNow(),
  },
  (t) => [check('password_credentials_hash_argon2id', sql`${t.passwordHash} like '$argon2id$%'`)],
);
