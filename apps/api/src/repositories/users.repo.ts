import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  accounts,
  analyticsConsentEvents,
  decks,
  displayNameSql,
  items,
  users,
  waitlistEntries,
  waitlistEvents,
} from '@gobbit/db';
import type { Db, DbExecutor } from '@gobbit/db';
import type { RegistrationReason } from '@gobbit/shared/auth';
import type { AnalyticsConsentChoice, AnalyticsConsentSource } from '@gobbit/shared/analytics';
import type { Language } from '@gobbit/shared/i18n';
import type { UserIdentity } from '../types';
import { hasSecondStepMethod } from './sessions.repo';

const currentUserColumns = {
  id: users.id,
  accountId: users.accountId,
  email: users.email,
  displayName: displayNameSql(),
};

const consentColumns = {
  analyticsConsent: users.analyticsConsent,
  analyticsConsentAt: users.analyticsConsentAt,
  analyticsConsentSource: users.analyticsConsentSource,
};

export type StoredAnalyticsConsent = {
  analyticsConsent: AnalyticsConsentChoice | null;
  analyticsConsentAt: Date | null;
  analyticsConsentSource: AnalyticsConsentSource | null;
};

export type SetAnalyticsConsentResult = {
  changed: boolean;
  from: AnalyticsConsentChoice | null;
  consent: StoredAnalyticsConsent;
};

const profileColumns = {
  id: users.id,
  email: users.email,
  displayName: displayNameSql(),
  username: users.username,
  firstName: users.firstName,
  lastName: users.lastName,
  location: users.location,
  avatar: users.avatar,
};

/** `email` is selected ONLY so the caller can compute initials; never put it in a DTO. */
export type ProfileRow = {
  id: string;
  email: string;
  displayName: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  location: string | null;
  avatar: { publicId: string; width?: number; height?: number } | null;
};

export type ProfilePatch = Partial<
  Pick<ProfileRow, 'username' | 'firstName' | 'lastName' | 'location' | 'avatar'>
>;

export type UserSummaryRow = Pick<
  ProfileRow,
  'id' | 'firstName' | 'lastName' | 'username' | 'avatar'
>;

/** D505: serialises registering doors per address; `email` is already lowercased. Held to the end of `tx`. */
export async function lockAddress(tx: DbExecutor, email: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('register:' || ${email}))`);
}

export function createUsersRepo(db: DbExecutor) {
  return {
    /** `email` must already be normalised (trimmed, lowercased) — emails are stored that way. */
    async findByEmail(email: string): Promise<UserIdentity | null> {
      const [row] = await db
        .select(currentUserColumns)
        .from(users)
        .where(and(eq(users.email, email), isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    /** A closed account inside its undo window (D572): the address is unknown to every live lookup. */
    async findClosedByEmail(email: string): Promise<{ id: string } | null> {
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), isNotNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    /** 065: password sign-in; unlike the other reads it sees closed accounts, to record them. */
    async findForSignIn(
      by: 'email' | 'username',
      lowered: string,
    ): Promise<{ id: string; closed: boolean } | null> {
      const [row] = await db
        .select({ id: users.id, deletedAt: users.deletedAt })
        .from(users)
        .where(
          by === 'email' ? eq(users.email, lowered) : sql`lower(${users.username}) = ${lowered}`,
        )
        // An address is unique among live users only.
        .orderBy(sql`${users.deletedAt} desc nulls first`)
        .limit(1);
      return row ? { id: row.id, closed: !!row.deletedAt } : null;
    },

    /** 065: true while the account is open; holds off a concurrent close until the tx ends. */
    async lockLive(id: string): Promise<boolean> {
      const rows = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, id), isNull(users.deletedAt)))
        .for('share');
      return rows.length > 0;
    },

    async findById(id: string): Promise<UserIdentity | null> {
      const [row] = await db
        .select(currentUserColumns)
        .from(users)
        .where(and(eq(users.id, id), isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    /** D729: for the worker, which has only the stored share. */
    async hasSecondStepMethod(id: string): Promise<boolean> {
      const [row] = await db
        .select({ has: sql<boolean>`${hasSecondStepMethod(db)}` })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      return row?.has ?? false;
    },

    /** Worker-only: the smart-share setting plus the email for the admin check; never returned to clients. */
    async smartShareOf(id: string): Promise<{ email: string; smartShare: boolean } | null> {
      const [row] = await db
        .select({ email: users.email, smartShare: users.smartShare })
        .from(users)
        .where(and(eq(users.id, id), isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    async profileById(id: string): Promise<ProfileRow | null> {
      const [row] = await db
        .select(profileColumns)
        .from(users)
        .where(and(eq(users.id, id), isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    /**
     * Explicit columns only. `email` is here ONLY for initials: callers must never return it.
     * Live users only (deleted ones are absent, like the other reads).
     */
    async summariesByIds(ids: string[]): Promise<UserSummaryRow[]> {
      if (ids.length === 0) return [];
      return db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          username: users.username,
          avatar: users.avatar,
        })
        .from(users)
        .where(and(inArray(users.id, ids), isNull(users.deletedAt)));
    },

    /** `lowerUsername` must already be lower-cased; matching is case-insensitive. */
    async findByUsername(lowerUsername: string): Promise<ProfileRow | null> {
      const [row] = await db
        .select(profileColumns)
        .from(users)
        .where(and(sql`lower(${users.username}) = ${lowerUsername}`, isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    /** Runs on the caller's transaction handle so the service can add username holds and events. */
    async updateProfile(
      tx: DbExecutor,
      userId: string,
      patch: ProfilePatch,
    ): Promise<ProfileRow | null> {
      if (Object.keys(patch).length === 0) return this.profileById(userId);
      const [row] = await tx
        .update(users)
        .set(patch)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .returning(profileColumns);
      return row ?? null;
    },

    /** Live users of an account — a deck's implicit owners (D33). */
    async listByAccount(accountId: string): Promise<UserIdentity[]> {
      return db
        .select(currentUserColumns)
        .from(users)
        .where(and(eq(users.accountId, accountId), isNull(users.deletedAt)))
        .orderBy(asc(users.createdAt), asc(users.id));
    },

    /** D259: the member's stored analytics choice (all null = not answered). */
    async findAnalyticsConsent(userId: string): Promise<StoredAnalyticsConsent | null> {
      const [row] = await db
        .select(consentColumns)
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    /** D585: null when never set (or the user is gone). */
    async findReaderLanguage(userId: string): Promise<Language | null> {
      const [row] = await db
        .select({ readerLanguage: users.readerLanguage })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .limit(1);
      return (row?.readerLanguage ?? null) as Language | null;
    },

    /** D586: true only if the stored value changed; choosing `en` over null is a change. */
    async setReaderLanguage(userId: string, language: Language): Promise<boolean> {
      const rows = await db
        .update(users)
        .set({ readerLanguage: language })
        .where(
          and(
            eq(users.id, userId),
            isNull(users.deletedAt),
            sql`${users.readerLanguage} IS DISTINCT FROM ${language}`,
          ),
        )
        .returning({ id: users.id });
      return rows.length > 0;
    },

    /** D587: never overwrites a set value. */
    async adoptIfUnset(userId: string): Promise<boolean> {
      const rows = await db
        .update(users)
        .set({ readerLanguage: 'he' })
        .where(and(eq(users.id, userId), isNull(users.readerLanguage)))
        .returning({ id: users.id });
      return rows.length > 0;
    },

    /** D297: whether the member gets reminder emails; null when the user is gone. */
    async findReminderEmails(userId: string): Promise<boolean | null> {
      const [row] = await db
        .select({ reminderEmails: users.reminderEmails })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .limit(1);
      return row?.reminderEmails ?? null;
    },

    /** D297: stores the choice; returns the previous value (null when the user is gone). */
    async setReminderEmails(userId: string, value: boolean): Promise<boolean | null> {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select({ reminderEmails: users.reminderEmails })
          .from(users)
          .where(and(eq(users.id, userId), isNull(users.deletedAt)))
          .for('update');
        if (!current) return null;
        if (current.reminderEmails !== value) {
          await tx.update(users).set({ reminderEmails: value }).where(eq(users.id, userId));
        }
        return current.reminderEmails;
      });
    },

    /**
     * D259: locks the user row, and when the value differs updates the three columns and inserts
     * the `analytics_consent_events` row in the same transaction. Same value → no write.
     */
    async setAnalyticsConsent(v: {
      userId: string;
      value: AnalyticsConsentChoice;
      source: AnalyticsConsentSource;
      requestId: string;
      at: Date;
    }): Promise<SetAnalyticsConsentResult | null> {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select(consentColumns)
          .from(users)
          .where(and(eq(users.id, v.userId), isNull(users.deletedAt)))
          .for('update');
        if (!current) return null;
        if (current.analyticsConsent === v.value) {
          return { changed: false, from: current.analyticsConsent, consent: current };
        }
        const [updated] = await tx
          .update(users)
          .set({
            analyticsConsent: v.value,
            analyticsConsentAt: v.at,
            analyticsConsentSource: v.source,
          })
          .where(eq(users.id, v.userId))
          .returning(consentColumns);
        await tx.insert(analyticsConsentEvents).values({
          userId: v.userId,
          fromValue: current.analyticsConsent,
          toValue: v.value,
          source: v.source,
          requestId: v.requestId,
          createdAt: v.at,
        });
        return { changed: true, from: current.analyticsConsent, consent: updated };
      });
    },

    /**
     * D25: account and user in one transaction; the account is named after the user. Only
     * `users.service.register` calls it (D241: `via` and `by` record why and by whom).
     */
    async createWithAccount(
      v: {
        email: string;
        displayName: string;
        via: RegistrationReason;
        by: string | null;
        /** D477: also takes a live waitlist entry for this address off the list, in the same transaction. */
        releaseWaitlist?: boolean;
      },
      tx: DbExecutor,
    ): Promise<{ user: UserIdentity; waitlistEntryId: string | null }> {
      const [account] = await tx
        .insert(accounts)
        .values({ name: v.displayName })
        .returning({ id: accounts.id });
      const [user] = await tx
        .insert(users)
        .values({
          accountId: account.id,
          email: v.email,
          displayName: v.displayName,
          registeredVia: v.via,
          registeredBy: v.by,
        })
        .returning(currentUserColumns);
      let waitlistEntryId: string | null = null;
      if (v.releaseWaitlist) {
        const [entry] = await tx
          .update(waitlistEntries)
          .set({ status: 'removed', removedAt: new Date(), removedBy: null })
          .where(
            and(
              eq(waitlistEntries.email, v.email),
              inArray(waitlistEntries.status, ['pending', 'confirmed']),
            ),
          )
          .returning({ id: waitlistEntries.id });
        if (entry) {
          await tx
            .insert(waitlistEvents)
            .values({ entryId: entry.id, action: 'removed', actorId: null });
          waitlistEntryId = entry.id;
        }
      }
      return { user, waitlistEntryId };
    },

    /** D505: nested on a transaction handle it becomes a savepoint. */
    transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return (db as Db).transaction(fn);
    },

    lockAddress,

    /** D539: invited person with no card of their own yet and no deck beyond the personal one. */
    async ownDeckNoteDue(userId: string): Promise<boolean> {
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, userId),
            inArray(users.registeredVia, ['deck_invite', 'link_invite', 'waitlist_invite']),
            isNull(users.ownDeckNoteDoneAt),
            sql`NOT EXISTS (SELECT 1 FROM ${items} JOIN ${decks} ON ${decks.id} = ${items.deckId}
              WHERE ${decks.ownerAccountId} = ${users.accountId} AND ${decks.isDefault}
                AND ${items.deletedAt} IS NULL)`,
            sql`NOT EXISTS (SELECT 1 FROM ${decks}
              WHERE ${decks.ownerAccountId} = ${users.accountId} AND ${decks.kind} <> 'personal'
                AND ${decks.deletedAt} IS NULL)`,
          ),
        )
        .limit(1);
      return !!row;
    },

    async markOwnDeckNoteDone(userId: string): Promise<boolean> {
      const rows = await db
        .update(users)
        .set({ ownDeckNoteDoneAt: sql`now()` })
        .where(and(eq(users.id, userId), isNull(users.ownDeckNoteDoneAt)))
        .returning({ id: users.id });
      return rows.length > 0;
    },
  };
}

export type UsersRepo = ReturnType<typeof createUsersRepo>;
