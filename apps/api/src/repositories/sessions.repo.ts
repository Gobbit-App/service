import { and, eq, exists, gt, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { SessionKind } from '@gobbit/shared';
import {
  authenticatorApps,
  deckDomains,
  displayNameSql,
  passkeys,
  rememberedDevices,
  sessions,
  users,
  type DbExecutor,
  type SessionRow,
} from '@gobbit/db';
import type { CurrentUser } from '../types';
import { createSecondStepRepo } from './second-step.repo';

/** What ending sessions took with it (D733). */
export interface EndedSessions {
  sessions: number;
  devices: number;
}

export interface NewSession {
  userId: string;
  tokenHash: string;
  kind: SessionKind;
  expiresAt: Date;
  userAgent: string | null;
  now: Date;
  /** D598: the custom domain this session was made on; null = main. */
  domainId?: string | null;
  /** D728: only a session made from a session starts confirmed. */
  secondStepAt?: Date | null;
}

/** D719: a confirmed authenticator app or any passkey, for the `users` row of the outer query. */
export function hasSecondStepMethod(db: DbExecutor) {
  return or(
    exists(
      db
        .select({ one: sql`1` })
        .from(authenticatorApps)
        .where(
          and(eq(authenticatorApps.userId, users.id), isNotNull(authenticatorApps.confirmedAt)),
        ),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(passkeys)
        .where(eq(passkeys.userId, users.id)),
    ),
  )!;
}

export function createSessionsRepo(db: DbExecutor) {
  return {
    async create(v: NewSession): Promise<SessionRow> {
      const [row] = await db
        .insert(sessions)
        .values({
          userId: v.userId,
          tokenHash: v.tokenHash,
          kind: v.kind,
          expiresAt: v.expiresAt,
          userAgent: v.userAgent,
          lastSeenAt: v.now,
          domainId: v.domainId ?? null,
          secondStepAt: v.secondStepAt ?? null,
        })
        .returning();
      return row;
    },

    /** A live session (not revoked, not expired at `now`) whose user still exists. */
    async findActiveByTokenHash(
      tokenHash: string,
      now: Date,
    ): Promise<{ session: SessionRow; user: CurrentUser } | null> {
      const [row] = await db
        .select({
          session: sessions,
          user: {
            id: users.id,
            accountId: users.accountId,
            email: users.email,
            displayName: displayNameSql(),
          },
          scopeDeckId: deckDomains.deckId,
          hasMethod: sql<boolean>`${hasSecondStepMethod(db)}`,
        })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .leftJoin(deckDomains, eq(deckDomains.id, sessions.domainId))
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
            isNull(users.deletedAt),
          ),
        )
        .limit(1);
      if (!row) return null;
      const { scopeDeckId, session, user } = row;
      const scope =
        session.domainId && scopeDeckId
          ? { deckId: scopeDeckId, domainId: session.domainId }
          : null;
      const { secondStepAt } = session;
      return {
        session,
        user: {
          ...user,
          scope,
          secondStepAt,
          hasMethod: row.hasMethod,
          stepPassed: secondStepAt !== null,
        },
      };
    },

    /** D27: one UPDATE slides both `last_seen_at` and `expires_at`. */
    async touch(id: string, now: Date, expiresAt: Date): Promise<void> {
      await db.update(sessions).set({ lastSeenAt: now, expiresAt }).where(eq(sessions.id, id));
    },

    async revoke(id: string, now: Date): Promise<void> {
      await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)));
    },

    /** D727: a revoked session is left alone, and false says so. */
    async markSecondStep(id: string, at: Date): Promise<boolean> {
      const rows = await db
        .update(sessions)
        .set({ secondStepAt: at })
        .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)))
        .returning({ id: sessions.id });
      return rows.length > 0;
    },

    /** D733: never moves an existing time; false when there is one or the session is revoked. */
    async markSecondStepIfNone(id: string, at: Date): Promise<boolean> {
      const rows = await db
        .update(sessions)
        .set({ secondStepAt: at })
        .where(and(eq(sessions.id, id), isNull(sessions.revokedAt), isNull(sessions.secondStepAt)))
        .returning({ id: sessions.id });
      return rows.length > 0;
    },

    /** Null for a pending session, `undefined` for one that has ended. */
    async findSecondStepAt(id: string): Promise<Date | null | undefined> {
      const [row] = await db
        .select({ at: sessions.secondStepAt })
        .from(sessions)
        .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)));
      return row?.at;
    },

    /** No session of the person counts as confirmed any more (FR-006). */
    async clearSecondStep(userId: string): Promise<void> {
      await db.update(sessions).set({ secondStepAt: null }).where(eq(sessions.userId, userId));
    },

    /** D598: ends every live session bound to a domain and forgets its devices (D733). */
    async revokeForDomain(domainId: string, now: Date): Promise<EndedSessions> {
      // Sessions first: a pass under way then writes no device, or its device is deleted here.
      return db.transaction(async (tx) => {
        const ended = await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.domainId, domainId), isNull(sessions.revokedAt)))
          .returning({ id: sessions.id });
        const devices = await tx
          .delete(rememberedDevices)
          .where(eq(rememberedDevices.domainId, domainId))
          .returning({ userId: rememberedDevices.userId });
        return { sessions: ended.length, devices: devices.length };
      });
    },

    /** Ends all of a person's sessions and forgets their devices (D733). */
    async revokeAllForUser(userId: string, now: Date): Promise<EndedSessions> {
      return db.transaction(async (tx) => {
        const ended = await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
          .returning({ id: sessions.id });
        const devices = await createSecondStepRepo(tx).deleteDevicesForUser(userId);
        return { sessions: ended.length, devices };
      });
    },

    /** Deletes sessions that expired or were revoked before `before`; returns how many. */
    async pruneEnded(before: Date): Promise<number> {
      const rows = await db
        .delete(sessions)
        .where(or(lt(sessions.expiresAt, before), lt(sessions.revokedAt, before)))
        .returning({ id: sessions.id });
      return rows.length;
    },
  };
}

export type SessionsRepo = ReturnType<typeof createSessionsRepo>;
