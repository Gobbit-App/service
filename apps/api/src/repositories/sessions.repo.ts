import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import type { SessionKind } from '@gobbit/shared';
import {
  deckDomains,
  displayNameSql,
  sessions,
  users,
  type DbExecutor,
  type SessionRow,
} from '@gobbit/db';
import type { CurrentUser } from '../types';

export interface NewSession {
  userId: string;
  tokenHash: string;
  kind: SessionKind;
  expiresAt: Date;
  userAgent: string | null;
  now: Date;
  /** D598: the custom domain this session was made on; null = main. */
  domainId?: string | null;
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
      return { session, user: { ...user, scope } };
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

    /** D598: ends every live session bound to a domain; returns how many. */
    async revokeForDomain(domainId: string, now: Date): Promise<number> {
      const rows = await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.domainId, domainId), isNull(sessions.revokedAt)))
        .returning({ id: sessions.id });
      return rows.length;
    },

    /** Returns how many sessions were ended. */
    async revokeAllForUser(userId: string, now: Date): Promise<number> {
      const rows = await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
        .returning({ id: sessions.id });
      return rows.length;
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
