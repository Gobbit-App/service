import { and, eq, gt, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import {
  accountDeletions,
  deckInviteLinks,
  decks,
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

    /** D575: the one atomic claim; erasure claims the same row with the opposite condition. */
    async claimUndo(tokenHash: string, at: Date): Promise<string | null> {
      const [row] = await db
        .update(accountDeletions)
        .set({ undoneAt: at, undoTokenHash: null })
        .where(
          and(
            eq(accountDeletions.undoTokenHash, tokenHash),
            isNull(accountDeletions.undoneAt),
            isNull(accountDeletions.erasingAt),
            isNull(accountDeletions.erasedAt),
            isNotNull(accountDeletions.userId),
            gt(accountDeletions.eraseAfter, at),
          ),
        )
        .returning({ userId: accountDeletions.userId });
      return row?.userId ?? null;
    },

    /** Brings back the decks this close took offline (same `deleted_at`), then the user; returns the deck ids. */
    async reopenUser(userId: string): Promise<string[]> {
      const [u] = await db
        .select({ accountId: users.accountId, deletedAt: users.deletedAt })
        .from(users)
        .where(eq(users.id, userId));
      if (!u?.deletedAt) return [];
      const rows = await db
        .update(decks)
        .set({ deletedAt: null })
        .where(and(eq(decks.ownerAccountId, u.accountId), eq(decks.deletedAt, u.deletedAt)))
        .returning({ id: decks.id });
      await db.update(users).set({ deletedAt: null }).where(eq(users.id, userId));
      return rows.map((r) => r.id);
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
