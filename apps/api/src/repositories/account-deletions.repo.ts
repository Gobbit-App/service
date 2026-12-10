import { and, eq, gt, inArray, isNotNull, isNull, like, lt, lte, or, sql } from 'drizzle-orm';
import { ACCOUNT_ERASE_BATCH, ACCOUNT_ERASE_LEASE_MINUTES } from '@gobbit/shared/limits';
import {
  accountDeletions,
  accounts,
  deckInviteLinks,
  ingestJobs,
  items,
  rateLimitCounters,
  usernameHolds,
  waitlistEntries,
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

    /** Locks the user row; true when it is already closed. */
    async lockUserClosed(userId: string): Promise<boolean> {
      const [u] = await db
        .select({ deletedAt: users.deletedAt })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      return !!u?.deletedAt;
    },

    async markUserClosed(userId: string, at: Date): Promise<void> {
      await db.update(users).set({ deletedAt: at }).where(eq(users.id, userId));
    },

    /** D575: the one atomic claim; erasure claims the same row with the opposite condition. */
    async claimUndo(
      tokenHash: string,
      at: Date,
    ): Promise<{ userId: string; deletionId: string } | null> {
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
        .returning({ userId: accountDeletions.userId, id: accountDeletions.id });
      return row?.userId ? { userId: row.userId, deletionId: row.id } : null;
    },

    /** Brings back the decks this close took offline (same `deleted_at`), then the user; returns the deck ids. */
    async reopenUser(userId: string): Promise<string[]> {
      const [u] = await db
        .select({ accountId: users.accountId, deletedAt: users.deletedAt })
        .from(users)
        .where(eq(users.id, userId));
      if (!u?.deletedAt) return [];
      const offline = await db
        .select({ id: decks.id, slug: decks.slug })
        .from(decks)
        .where(and(eq(decks.ownerAccountId, u.accountId), eq(decks.deletedAt, u.deletedAt)));
      for (const d of offline) {
        // the slug may have been taken while the deck was offline: restore under a free one
        let slug = d.slug;
        for (let n = 2; ; n++) {
          const [taken] = await db
            .select({ id: decks.id })
            .from(decks)
            .where(and(eq(decks.slug, slug), isNull(decks.deletedAt)));
          if (!taken) break;
          slug = `${d.slug}-${n}`;
        }
        await db.update(decks).set({ deletedAt: null, slug }).where(eq(decks.id, d.id));
      }
      await db.update(users).set({ deletedAt: null }).where(eq(users.id, userId));
      return offline.map((d) => d.id);
    },

    /** D571: the claim; undo claims the same row with the opposite condition. A failed run's claim is taken again once its lease ran out, and only while the user is still closed. */
    async claimErase(id: string, at: Date): Promise<string | null> {
      const [row] = await db
        .update(accountDeletions)
        .set({ erasingAt: at })
        .where(
          and(
            eq(accountDeletions.id, id),
            isNull(accountDeletions.undoneAt),
            isNull(accountDeletions.erasedAt),
            isNotNull(accountDeletions.userId),
            or(
              isNull(accountDeletions.erasingAt),
              lt(
                accountDeletions.erasingAt,
                new Date(at.getTime() - ACCOUNT_ERASE_LEASE_MINUTES * 60_000),
              ),
            ),
            sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${accountDeletions.userId} AND u.deleted_at IS NOT NULL)`,
          ),
        )
        .returning({ userId: accountDeletions.userId });
      return row?.userId ?? null;
    },

    async listDue(at: Date): Promise<string[]> {
      const rows = await db
        .select({ id: accountDeletions.id })
        .from(accountDeletions)
        .where(
          and(
            lte(accountDeletions.eraseAfter, at),
            isNull(accountDeletions.undoneAt),
            isNull(accountDeletions.erasedAt),
          ),
        )
        .orderBy(accountDeletions.eraseAfter)
        .limit(ACCOUNT_ERASE_BATCH);
      return rows.map((r) => r.id);
    },

    async subject(userId: string) {
      const [row] = await db
        .select({
          id: users.id,
          accountId: users.accountId,
          email: users.email,
          username: users.username,
        })
        .from(users)
        .where(eq(users.id, userId));
      return row ?? null;
    },

    /** Every deck the account owns, soft-deleted ones included. */
    async ownedDecks(accountId: string) {
      return db
        .select({ id: decks.id, kind: decks.kind, deletedAt: decks.deletedAt })
        .from(decks)
        .where(eq(decks.ownerAccountId, accountId));
    },

    /** D571 step 4: what the cascade can't reach, then the account itself. */
    async erase(v: {
      deletionId: string;
      userId: string;
      accountId: string;
      email: string;
      username: string | null;
      holdUntil: Date;
      at: Date;
    }): Promise<void> {
      await db
        .delete(items)
        .where(and(eq(items.createdBy, v.userId), eq(items.status, 'proposed')));
      await db.delete(magicLinks).where(eq(magicLinks.email, v.email));
      await db.delete(deckInvites).where(eq(deckInvites.email, v.email));
      await db.delete(waitlistEntries).where(eq(waitlistEntries.email, v.email));
      await db
        .update(ingestJobs)
        .set({ raw: null, normalized: null })
        .where(eq(ingestJobs.userId, v.userId));
      await db.delete(rateLimitCounters).where(like(rateLimitCounters.key, `%${v.userId}%`));
      if (v.username) {
        await db
          .insert(usernameHolds)
          .values({
            usernameLower: v.username.toLowerCase(),
            releasedBy: null,
            holdUntil: v.holdUntil,
          })
          .onConflictDoUpdate({
            target: usernameHolds.usernameLower,
            set: { releasedBy: null, holdUntil: v.holdUntil },
          });
      }
      await db.delete(accounts).where(eq(accounts.id, v.accountId));
      await db
        .update(accountDeletions)
        .set({ erasedAt: v.at, undoTokenHash: null })
        .where(eq(accountDeletions.id, v.deletionId));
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
