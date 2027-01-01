import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  displayNameSql,
  ingestTokens,
  users,
  type DbExecutor,
  type IngestTokenRow,
} from '@gobbit/db';
import type { CurrentUser } from '../types';
import { hasSecondStepMethod } from './sessions.repo';

export interface NewIngestTokenValues {
  userId: string;
  deckId: string | null;
  label: string;
  tokenHash: string;
  prefix: string;
  /** D729: when the session making the token passed its second step. */
  secondStepAt: Date | null;
}

/** D99: ingest-only tokens; a revoked token is kept (revoked_at) so its hash never matches again. */
export function createIngestTokensRepo(db: DbExecutor) {
  return {
    async create(v: NewIngestTokenValues): Promise<IngestTokenRow> {
      return db.transaction(async (tx) => {
        // D729: removing the last method holds this lock while it clears the tokens' passes.
        const owner = eq(users.id, v.userId);
        await tx.select({ id: users.id }).from(users).where(owner).for('update');
        const [method] = await tx
          .select({ has: sql<boolean>`${hasSecondStepMethod(tx)}` })
          .from(users)
          .where(owner);
        const secondStepAt = method?.has ? v.secondStepAt : null;
        const [row] = await tx
          .insert(ingestTokens)
          .values({ ...v, secondStepAt })
          .returning();
        return row;
      });
    },

    async listLive(userId: string): Promise<IngestTokenRow[]> {
      return await db
        .select()
        .from(ingestTokens)
        .where(and(eq(ingestTokens.userId, userId), isNull(ingestTokens.revokedAt)))
        .orderBy(desc(ingestTokens.createdAt));
    },

    async countLive(userId: string): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(ingestTokens)
        .where(and(eq(ingestTokens.userId, userId), isNull(ingestTokens.revokedAt)));
      return row?.n ?? 0;
    },

    /** Revokes one of the user's live tokens; false when there was none. */
    async revoke(userId: string, id: string, now: Date): Promise<boolean> {
      const rows = await db
        .update(ingestTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(ingestTokens.id, id),
            eq(ingestTokens.userId, userId),
            isNull(ingestTokens.revokedAt),
          ),
        )
        .returning({ id: ingestTokens.id });
      return rows.length > 0;
    },

    /** D729: none of the person's tokens publishes directly any more. */
    async clearSecondStep(userId: string): Promise<void> {
      await db
        .update(ingestTokens)
        .set({ secondStepAt: null })
        .where(eq(ingestTokens.userId, userId));
    },

    /** A live token whose user still exists. */
    async findLiveByHash(
      tokenHash: string,
    ): Promise<{ token: IngestTokenRow; user: CurrentUser } | null> {
      const [row] = await db
        .select({
          token: ingestTokens,
          user: {
            id: users.id,
            accountId: users.accountId,
            email: users.email,
            displayName: displayNameSql(),
          },
          hasMethod: sql<boolean>`${hasSecondStepMethod(db)}`,
        })
        .from(ingestTokens)
        .innerJoin(users, eq(users.id, ingestTokens.userId))
        .where(
          and(
            eq(ingestTokens.tokenHash, tokenHash),
            isNull(ingestTokens.revokedAt),
            isNull(users.deletedAt),
          ),
        )
        .limit(1);
      if (!row) return null;
      // D729: passed means the token carries its session's pass and the person has a method.
      const { secondStepAt } = row.token;
      const pass = {
        secondStepAt,
        hasMethod: row.hasMethod,
        stepPassed: secondStepAt !== null && row.hasMethod,
      };
      return { token: row.token, user: { ...row.user, ...pass } };
    },

    async touch(id: string, now: Date): Promise<void> {
      await db.update(ingestTokens).set({ lastUsedAt: now }).where(eq(ingestTokens.id, id));
    },
  };
}

export type IngestTokensRepo = ReturnType<typeof createIngestTokensRepo>;
