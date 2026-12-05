import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import {
  googleIdentities,
  googleSignIns,
  users,
  type DbExecutor,
  type GoogleIdentityRow,
  type GoogleSignInRow,
} from '@gobbit/db';

export const GOOGLE_ATTEMPT_TTL_MS = 10 * 60_000;
const CLEANUP_AFTER_MS = 24 * 60 * 60_000;

export interface NewGoogleAttempt {
  stateHash: string;
  nonce: string;
  codeVerifier: string;
  next?: string | null;
  inviteLinkId?: string | null;
}

export function createGoogleSignInRepo(db: DbExecutor) {
  return {
    /** Also drops attempts that expired over a day ago, so the table needs no sweep job. */
    async createAttempt(v: NewGoogleAttempt, now: Date): Promise<GoogleSignInRow> {
      await db
        .delete(googleSignIns)
        .where(lt(googleSignIns.expiresAt, new Date(now.getTime() - CLEANUP_AFTER_MS)));
      const [row] = await db
        .insert(googleSignIns)
        .values({
          stateHash: v.stateHash,
          nonce: v.nonce,
          codeVerifier: v.codeVerifier,
          next: v.next ?? null,
          inviteLinkId: v.inviteLinkId ?? null,
          expiresAt: new Date(now.getTime() + GOOGLE_ATTEMPT_TTL_MS),
        })
        .returning();
      return row;
    },

    /** One atomic statement: null means unknown, used or expired. */
    async consumeAttempt(stateHash: string, now: Date): Promise<GoogleSignInRow | null> {
      const [row] = await db
        .update(googleSignIns)
        .set({ usedAt: now })
        .where(
          and(
            eq(googleSignIns.stateHash, stateHash),
            isNull(googleSignIns.usedAt),
            gt(googleSignIns.expiresAt, now),
          ),
        )
        .returning();
      return row ?? null;
    },

    async findIdentityBySubject(subject: string) {
      const [row] = await db
        .select({ identity: googleIdentities, user: users })
        .from(googleIdentities)
        .innerJoin(users, eq(users.id, googleIdentities.userId))
        .where(and(eq(googleIdentities.subject, subject), isNull(users.deletedAt)))
        .limit(1);
      return row ?? null;
    },

    async findIdentityByUser(userId: string): Promise<GoogleIdentityRow | null> {
      const [row] = await db
        .select()
        .from(googleIdentities)
        .where(eq(googleIdentities.userId, userId))
        .limit(1);
      return row ?? null;
    },

    /**
     * Null when the subject is already linked to a live user (including a racing identical pair).
     * Linking a second subject to a user throws on `google_identities_user_uq`.
     */
    async linkIdentity(userId: string, subject: string): Promise<GoogleIdentityRow | null> {
      const [row] = await db
        .insert(googleIdentities)
        .values({ userId, subject })
        .onConflictDoUpdate({
          target: googleIdentities.subject,
          set: { userId },
          setWhere: sql`exists (select 1 from ${users} where ${users.id} = ${googleIdentities.userId} and ${users.deletedAt} is not null)`,
        })
        .returning();
      return row ?? null;
    },
  };
}

export type GoogleSignInRepo = ReturnType<typeof createGoogleSignInRepo>;
