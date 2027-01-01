import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import type { MagicLinkPurpose } from '@gobbit/shared';
import { magicLinks, type DbExecutor, type MagicLinkRow } from '@gobbit/db';

export interface NewMagicLink {
  email: string;
  tokenHash: string;
  purpose: MagicLinkPurpose;
  membershipId?: string | null;
  inviteLinkId?: string | null;
  deckInviteId?: string | null;
  waitlistEntryId?: string | null;
  next?: string | null;
  expiresAt: Date;
  requestedIp?: string | null;
  domainId?: string | null;
  setsPassword?: boolean;
  /** D728: hand-off rows only. */
  secondStepAt?: Date | null;
}

export function createMagicLinksRepo(db: DbExecutor) {
  return {
    async create(v: NewMagicLink): Promise<MagicLinkRow> {
      const [row] = await db
        .insert(magicLinks)
        .values({
          email: v.email,
          tokenHash: v.tokenHash,
          purpose: v.purpose,
          membershipId: v.membershipId ?? null,
          inviteLinkId: v.inviteLinkId ?? null,
          deckInviteId: v.deckInviteId ?? null,
          waitlistEntryId: v.waitlistEntryId ?? null,
          next: v.next ?? null,
          expiresAt: v.expiresAt,
          requestedIp: v.requestedIp ?? null,
          domainId: v.domainId ?? null,
          setsPassword: v.setsPassword ?? false,
          secondStepAt: v.secondStepAt ?? null,
        })
        .returning();
      return row;
    },

    /** D23: one atomic statement; null means invalid, used or expired. */
    async consume(tokenHash: string, now: Date): Promise<MagicLinkRow | null> {
      const [row] = await db
        .update(magicLinks)
        .set({ usedAt: now })
        .where(
          and(
            eq(magicLinks.tokenHash, tokenHash),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        )
        .returning();
      return row ?? null;
    },

    /**
     * D37 resend: every still-usable invite link of this membership stops working (it reads as
     * `expired`), so only the newest invite can be accepted.
     */
    async expireUnusedForMembership(membershipId: string, now: Date): Promise<void> {
      await db
        .update(magicLinks)
        .set({ expiresAt: now })
        .where(
          and(
            eq(magicLinks.membershipId, membershipId),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        );
    },

    /** D598: every unconsumed link minted for a domain (sign-in, typed invite, hand-off) stops working. */
    async expireUnusedForDomain(domainId: string, now: Date): Promise<number> {
      const rows = await db
        .update(magicLinks)
        .set({ expiresAt: now })
        .where(
          and(
            eq(magicLinks.domainId, domainId),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        )
        .returning({ id: magicLinks.id });
      return rows.length;
    },

    /** D653: the address's unused hand-off and password links stop working. */
    async expireUnusedForPasswordSet(email: string, now: Date): Promise<void> {
      await db
        .update(magicLinks)
        // The epoch, not `now`: a consume that read its clock just before and is waiting on this row must still fail.
        .set({ expiresAt: new Date(0) })
        .where(
          and(
            eq(magicLinks.email, email),
            or(eq(magicLinks.purpose, 'handoff'), eq(magicLinks.setsPassword, true)),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        );
    },

    /** D727: voids the address's unused hand-off links. */
    async voidHandoffs(email: string, now: Date): Promise<void> {
      await db
        .update(magicLinks)
        // Spent, and expired at the epoch so a consume already waiting on the row fails.
        .set({ usedAt: now, expiresAt: new Date(0) })
        .where(
          and(
            eq(magicLinks.email, email),
            eq(magicLinks.purpose, 'handoff'),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        );
    },

    /** D37 for an address invite: only the newest link of the invite stays usable. */
    async expireUnusedForDeckInvite(deckInviteId: string, now: Date): Promise<void> {
      await db
        .update(magicLinks)
        .set({ expiresAt: now })
        .where(
          and(
            eq(magicLinks.deckInviteId, deckInviteId),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        );
    },

    /** D532: a resend leaves only its newest link usable. */
    async expireUnusedForWaitlistEntry(entryId: string, now: Date): Promise<void> {
      await db
        .update(magicLinks)
        .set({ expiresAt: now })
        .where(
          and(
            eq(magicLinks.waitlistEntryId, entryId),
            isNull(magicLinks.usedAt),
            gt(magicLinks.expiresAt, now),
          ),
        );
    },

    /** True when a later link exists for the entry, i.e. this one was replaced by a resend. */
    async hasNewerForWaitlistEntry(entryId: string, after: Date): Promise<boolean> {
      const [row] = await db
        .select({ id: magicLinks.id })
        .from(magicLinks)
        .where(and(eq(magicLinks.waitlistEntryId, entryId), gt(magicLinks.createdAt, after)))
        .limit(1);
      return !!row;
    },

    /** Only used to classify why a consume failed. */
    async findByTokenHash(tokenHash: string): Promise<MagicLinkRow | null> {
      const [row] = await db
        .select()
        .from(magicLinks)
        .where(eq(magicLinks.tokenHash, tokenHash))
        .limit(1);
      return row ?? null;
    },

    /** Deletes links both created and expired before `before` (D653 sets some expiries to the epoch). */
    async pruneExpired(before: Date): Promise<number> {
      const rows = await db
        .delete(magicLinks)
        .where(and(lt(magicLinks.expiresAt, before), lt(magicLinks.createdAt, before)))
        .returning({ id: magicLinks.id });
      return rows.length;
    },
  };
}

export type MagicLinksRepo = ReturnType<typeof createMagicLinksRepo>;
