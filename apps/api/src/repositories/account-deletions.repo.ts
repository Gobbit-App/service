import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import {
  accountDeletions,
  deckInviteLinks,
  deckInvites,
  ingestTokens,
  magicLinks,
  memberships,
  pushSubscriptions,
  users,
  type DbExecutor,
} from '@gobbit/db';

/** 060: the writes of closing an account; every method runs on the caller's transaction. */
export function createAccountDeletionsRepo(db: DbExecutor) {
  return {
    async insert(v: typeof accountDeletions.$inferInsert): Promise<string> {
      const [row] = await db
        .insert(accountDeletions)
        .values(v)
        .returning({ id: accountDeletions.id });
      return row.id;
    },

    async markUserClosed(userId: string, at: Date): Promise<void> {
      await db.update(users).set({ deletedAt: at }).where(eq(users.id, userId));
    },

    /** Push devices go, the ingest tokens stop working (erasure deletes their rows). */
    async dropCredentials(userId: string, at: Date): Promise<void> {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
      await db
        .update(ingestTokens)
        .set({ revokedAt: at })
        .where(and(eq(ingestTokens.userId, userId), isNull(ingestTokens.revokedAt)));
    },

    /** Invites the person sent and invites to their address stop working; rows stay as deck history. */
    async cancelInvites(user: { id: string; email: string }, at: Date): Promise<void> {
      await db
        .update(deckInvites)
        .set({ cancelledAt: at, cancelledBy: user.id })
        .where(
          and(
            or(eq(deckInvites.invitedBy, user.id), eq(deckInvites.email, user.email)),
            isNull(deckInvites.convertedAt),
            isNull(deckInvites.cancelledAt),
          ),
        );
      await db
        .update(deckInviteLinks)
        .set({ revokedAt: at, revokedBy: user.id, updatedAt: at })
        .where(
          and(
            eq(deckInviteLinks.createdBy, user.id),
            isNull(deckInviteLinks.acceptedAt),
            isNull(deckInviteLinks.revokedAt),
            gt(deckInviteLinks.expiresAt, at),
          ),
        );
      const pendingSent = db
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(
            eq(memberships.invitedBy, user.id),
            isNull(memberships.acceptedAt),
            isNull(memberships.deletedAt),
          ),
        );
      const inviteIds = db
        .select({ id: deckInvites.id })
        .from(deckInvites)
        .where(eq(deckInvites.invitedBy, user.id));
      await db
        .update(magicLinks)
        .set({ expiresAt: at })
        .where(
          and(
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, at),
            or(
              eq(magicLinks.email, user.email),
              inArray(magicLinks.membershipId, pendingSent),
              inArray(magicLinks.deckInviteId, inviteIds),
            ),
          ),
        );
    },
  };
}

export type AccountDeletionsRepo = ReturnType<typeof createAccountDeletionsRepo>;
