import { and, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { SECOND_STEP_APP_PAUSE_AFTER } from '@gobbit/shared';
import {
  authenticatorApps,
  decks,
  memberships,
  passkeyChallenges,
  passkeys,
  recoveryCodes,
  rememberedDevices,
  users,
  type DbExecutor,
} from '@gobbit/db';

type ChallengePurpose = typeof passkeyChallenges.$inferInsert.purpose;

/** 072: second-step methods, codes, prompts and remembered devices. Rules are the service's. */
export function createSecondStepRepo(db: DbExecutor) {
  const appOf = (userId: string) => eq(authenticatorApps.userId, userId);
  const confirmedApp = (userId: string) =>
    and(appOf(userId), sql`${authenticatorApps.confirmedAt} is not null`);

  return {
    /** Serialises a person's method changes until the caller's transaction ends (D727). */
    async lockUser(userId: string): Promise<void> {
      await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
    },

    /** True for a maintainer or owner (account owner included) of a deck that is not personal. */
    async managesSharedDeck(userId: string): Promise<boolean> {
      const [row] = await db
        .select({ id: decks.id })
        .from(decks)
        .innerJoin(users, eq(users.id, userId))
        .leftJoin(
          memberships,
          and(
            eq(memberships.deckId, decks.id),
            eq(memberships.userId, users.id),
            inArray(memberships.role, ['owner', 'maintainer']),
            isNotNull(memberships.acceptedAt),
            isNull(memberships.deletedAt),
          ),
        )
        .where(
          and(
            ne(decks.kind, 'personal'),
            isNull(decks.deletedAt),
            or(eq(decks.ownerAccountId, users.accountId), isNotNull(memberships.id)),
          ),
        )
        .limit(1);
      return !!row;
    },

    async findUsername(userId: string): Promise<string | null> {
      const [row] = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, userId));
      return row?.username ?? null;
    },

    async findApp(userId: string) {
      const [row] = await db.select().from(authenticatorApps).where(appOf(userId));
      return row ?? null;
    },

    /** A second start replaces an unfinished one; false when an app is already confirmed. */
    async startApp(userId: string, keySealed: string, now: Date): Promise<boolean> {
      const rows = await db
        .insert(authenticatorApps)
        .values({ userId, keySealed, createdAt: now })
        .onConflictDoUpdate({
          target: authenticatorApps.userId,
          set: { keySealed, createdAt: now },
          setWhere: isNull(authenticatorApps.confirmedAt),
        })
        .returning({ userId: authenticatorApps.userId });
      return rows.length > 0;
    },

    async confirmApp(userId: string, step: number, now: Date): Promise<boolean> {
      const rows = await db
        .update(authenticatorApps)
        .set({ confirmedAt: now, lastStep: step })
        .where(and(appOf(userId), isNull(authenticatorApps.confirmedAt)))
        .returning({ userId: authenticatorApps.userId });
      return rows.length > 0;
    },

    /** False when the step was already used, or the app is unconfirmed or paused. */
    async acceptAppStep(userId: string, step: number, now: Date): Promise<boolean> {
      const rows = await db
        .update(authenticatorApps)
        .set({ lastStep: step, lastUsedAt: now, wrongInARow: 0 })
        .where(
          and(
            confirmedApp(userId),
            lt(authenticatorApps.lastStep, step),
            lt(authenticatorApps.wrongInARow, SECOND_STEP_APP_PAUSE_AFTER),
          ),
        )
        .returning({ userId: authenticatorApps.userId });
      return rows.length > 0;
    },

    /** The new count, or null when not counted; only one try ever gets the pausing number. */
    async countWrongCode(userId: string): Promise<number | null> {
      const [row] = await db
        .update(authenticatorApps)
        .set({ wrongInARow: sql`${authenticatorApps.wrongInARow} + 1` })
        .where(
          and(confirmedApp(userId), lt(authenticatorApps.wrongInARow, SECOND_STEP_APP_PAUSE_AFTER)),
        )
        .returning({ wrongInARow: authenticatorApps.wrongInARow });
      return row?.wrongInARow ?? null;
    },

    /** For a pass by another method. */
    async clearWrongCodes(userId: string): Promise<void> {
      await db.update(authenticatorApps).set({ wrongInARow: 0 }).where(appOf(userId));
    },

    async deleteApp(userId: string): Promise<boolean> {
      const rows = await db
        .delete(authenticatorApps)
        .where(appOf(userId))
        .returning({ userId: authenticatorApps.userId });
      return rows.length > 0;
    },

    async listPasskeys(userId: string) {
      return db
        .select()
        .from(passkeys)
        .where(eq(passkeys.userId, userId))
        .orderBy(passkeys.createdAt, passkeys.id);
    },

    async findPasskey(userId: string, credentialId: string) {
      const [row] = await db
        .select()
        .from(passkeys)
        .where(and(eq(passkeys.userId, userId), eq(passkeys.credentialId, credentialId)));
      return row ?? null;
    },

    /** Null when the credential is already registered. */
    async addPasskey(v: typeof passkeys.$inferInsert) {
      const [row] = await db.insert(passkeys).values(v).onConflictDoNothing().returning();
      return row ?? null;
    },

    /** False when the counter did not move forward; authenticators without one stay at 0. */
    async usePasskey(id: string, signCount: number, now: Date): Promise<boolean> {
      const forward = lt(passkeys.signCount, signCount);
      const rows = await db
        .update(passkeys)
        .set({ signCount, lastUsedAt: now })
        .where(
          and(
            eq(passkeys.id, id),
            signCount === 0 ? or(forward, eq(passkeys.signCount, 0)) : forward,
          ),
        )
        .returning({ id: passkeys.id });
      return rows.length > 0;
    },

    async deletePasskey(userId: string, id: string): Promise<boolean> {
      const rows = await db
        .delete(passkeys)
        .where(and(eq(passkeys.userId, userId), eq(passkeys.id, id)))
        .returning({ id: passkeys.id });
      return rows.length > 0;
    },

    async replaceRecoveryCodes(userId: string, codeHashes: string[]): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
        await tx.insert(recoveryCodes).values(codeHashes.map((codeHash) => ({ userId, codeHash })));
      });
    },

    /** One use: false for an unknown or already used code. */
    async useRecoveryCode(userId: string, codeHash: string, now: Date): Promise<boolean> {
      const rows = await db
        .update(recoveryCodes)
        .set({ usedAt: now })
        .where(
          and(
            eq(recoveryCodes.userId, userId),
            eq(recoveryCodes.codeHash, codeHash),
            isNull(recoveryCodes.usedAt),
          ),
        )
        .returning({ userId: recoveryCodes.userId });
      return rows.length > 0;
    },

    async countRecoveryCodesLeft(userId: string): Promise<number> {
      return db.$count(
        recoveryCodes,
        and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)),
      );
    },

    async deleteRecoveryCodes(userId: string): Promise<void> {
      await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
    },

    /** A new prompt replaces the session's old one. */
    async putChallenge(v: typeof passkeyChallenges.$inferInsert): Promise<void> {
      const { purpose, challenge, expiresAt } = v;
      await db.insert(passkeyChallenges).values(v).onConflictDoUpdate({
        target: passkeyChallenges.sessionId,
        set: { purpose, challenge, expiresAt },
      });
    },

    /** Consumes the session's prompt; null when expired or asked for the other purpose. */
    async takeChallenge(
      sessionId: string,
      purpose: ChallengePurpose,
      now: Date,
    ): Promise<string | null> {
      const [row] = await db
        .delete(passkeyChallenges)
        .where(eq(passkeyChallenges.sessionId, sessionId))
        .returning();
      return row && row.purpose === purpose && row.expiresAt > now ? row.challenge : null;
    },

    async addDevice(v: typeof rememberedDevices.$inferInsert): Promise<void> {
      await db.insert(rememberedDevices).values(v);
    },

    async findDevice(v: { tokenHash: string; userId: string; domainId: string | null; now: Date }) {
      const [row] = await db
        .select()
        .from(rememberedDevices)
        .where(
          and(
            eq(rememberedDevices.tokenHash, v.tokenHash),
            eq(rememberedDevices.userId, v.userId),
            v.domainId
              ? eq(rememberedDevices.domainId, v.domainId)
              : isNull(rememberedDevices.domainId),
            gt(rememberedDevices.expiresAt, v.now),
          ),
        );
      return row ?? null;
    },

    /** Not scoped to a person: a new pass in the same browser replaces whoever was there. */
    async deleteDevice(tokenHash: string): Promise<void> {
      await db.delete(rememberedDevices).where(eq(rememberedDevices.tokenHash, tokenHash));
    },

    /** Returns how many were forgotten. */
    async deleteDevicesForUser(userId: string): Promise<number> {
      const rows = await db
        .delete(rememberedDevices)
        .where(eq(rememberedDevices.userId, userId))
        .returning({ userId: rememberedDevices.userId });
      return rows.length;
    },

    async countDevices(userId: string, now: Date): Promise<number> {
      return db.$count(
        rememberedDevices,
        and(eq(rememberedDevices.userId, userId), gt(rememberedDevices.expiresAt, now)),
      );
    },

    async pruneExpiredDevices(now: Date): Promise<number> {
      const rows = await db
        .delete(rememberedDevices)
        .where(lte(rememberedDevices.expiresAt, now))
        .returning({ userId: rememberedDevices.userId });
      return rows.length;
    },
  };
}

export type SecondStepRepo = ReturnType<typeof createSecondStepRepo>;
