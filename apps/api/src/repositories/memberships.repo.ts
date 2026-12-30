import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { MemberRole } from '@gobbit/shared';
import {
  deckDomains,
  displayNameSql,
  memberships,
  users,
  type DbExecutor,
  type MembershipRow,
} from '@gobbit/db';

export interface MembershipWithUser {
  membership: MembershipRow;
  user: { id: string; email: string; displayName: string };
}

const userColumns = { id: users.id, email: users.email, displayName: displayNameSql() };

export function createMembershipsRepo(db: DbExecutor) {
  return {
    /** The live (not soft-deleted) membership of `userId` on `deckId`, pending or accepted. */
    async findActive(deckId: string, userId: string): Promise<MembershipRow | null> {
      const [row] = await db
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.deckId, deckId),
            eq(memberships.userId, userId),
            isNull(memberships.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    },

    /** 062 D599: a deck with an active custom domain is reachable only from that domain. */
    async hasActiveDomain(deckId: string): Promise<boolean> {
      const [row] = await db
        .select({ id: deckDomains.id })
        .from(deckDomains)
        .where(and(eq(deckDomains.deckId, deckId), eq(deckDomains.status, 'active')))
        .limit(1);
      return !!row;
    },

    /** True when the address has a live membership (pending or accepted) on the deck. */
    async hasLive(deckId: string, email: string): Promise<boolean> {
      const [row] = await db
        .select({ id: memberships.id })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.deckId, deckId),
            eq(users.email, email),
            isNull(memberships.deletedAt),
          ),
        )
        .limit(1);
      return !!row;
    },

    /** True only for the first dismissal of an accepted, live membership; later calls change nothing. */
    async dismissWelcome(id: string, now: Date): Promise<boolean> {
      const rows = await db
        .update(memberships)
        .set({ welcomeDismissedAt: now })
        .where(
          and(
            eq(memberships.id, id),
            isNotNull(memberships.acceptedAt),
            isNull(memberships.deletedAt),
            isNull(memberships.welcomeDismissedAt),
          ),
        )
        .returning({ id: memberships.id });
      return rows.length > 0;
    },

    /** Includes soft-deleted rows; callers decide what a deleted membership means. */
    async findById(id: string): Promise<MembershipRow | null> {
      const [row] = await db.select().from(memberships).where(eq(memberships.id, id)).limit(1);
      return row ?? null;
    },

    async listByDeck(deckId: string): Promise<MembershipWithUser[]> {
      return db
        .select({ membership: memberships, user: userColumns })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.deckId, deckId),
            isNull(memberships.deletedAt),
            isNull(users.deletedAt),
          ),
        )
        .orderBy(asc(memberships.invitedAt), asc(memberships.id));
    },

    async create(v: {
      deckId: string;
      userId: string;
      role: MemberRole;
      invitedBy: string | null;
      invitedByEmail?: boolean;
      expiresAt?: Date;
      now: Date;
    }): Promise<MembershipRow> {
      const [row] = await db
        .insert(memberships)
        .values({
          deckId: v.deckId,
          userId: v.userId,
          role: v.role,
          invitedBy: v.invitedBy,
          invitedByEmail: v.invitedByEmail ?? false,
          invitedAt: v.now,
          expiresAt: v.expiresAt ?? null,
        })
        .returning();
      return row;
    },

    /** D37 resend to a pending member: the new invite's role, inviter and time replace the old. */
    async reinvite(
      id: string,
      v: {
        role: MemberRole;
        invitedBy: string;
        invitedByEmail: boolean;
        expiresAt?: Date;
        now: Date;
      },
    ): Promise<MembershipRow> {
      const [row] = await db
        .update(memberships)
        .set({
          role: v.role,
          invitedBy: v.invitedBy,
          invitedByEmail: v.invitedByEmail,
          invitedAt: v.now,
          ...(v.expiresAt ? { expiresAt: v.expiresAt } : {}),
        })
        .where(and(eq(memberships.id, id), isNull(memberships.acceptedAt)))
        .returning();
      return row;
    },

    /** Sets `accepted_at` once; true only when this call set it. */
    async accept(id: string, now: Date): Promise<boolean> {
      const rows = await db
        .update(memberships)
        .set({ acceptedAt: now })
        .where(and(eq(memberships.id, id), isNull(memberships.acceptedAt)))
        .returning({ id: memberships.id });
      return rows.length > 0;
    },

    /**
     * D185: sets an accepted member's role. With `guardLastOwner` the deck's accepted owner
     * memberships are locked first and the change is refused when it would demote the last one.
     */
    async updateRole(
      id: string,
      deckId: string,
      role: MemberRole,
      opts: { guardLastOwner: boolean },
    ): Promise<MembershipRow | 'last-owner'> {
      return db.transaction(async (tx) => {
        if (opts.guardLastOwner) {
          const owners = await tx
            .select({ id: memberships.id })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(
              and(
                eq(memberships.deckId, deckId),
                eq(memberships.role, 'owner'),
                isNotNull(memberships.acceptedAt),
                isNull(memberships.deletedAt),
                isNull(users.deletedAt),
              ),
            )
            .for('update', { of: memberships });
          if (owners.length <= 1) return 'last-owner';
        }
        const [row] = await tx
          .update(memberships)
          .set({ role })
          .where(and(eq(memberships.id, id), isNull(memberships.deletedAt)))
          .returning();
        return row;
      });
    },

    /** D576: an accepted live membership whose user is not closed, with the user's account. */
    async findLiveAccepted(
      deckId: string,
      userId: string,
    ): Promise<{ id: string; accountId: string } | null> {
      const [row] = await db
        .select({ id: memberships.id, accountId: users.accountId })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.deckId, deckId),
            eq(memberships.userId, userId),
            isNotNull(memberships.acceptedAt),
            isNull(memberships.deletedAt),
            isNull(users.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    },

    /** D576: makes the user an accepted owner member, keeping an existing live row's other fields. */
    async upsertAcceptedOwner(deckId: string, userId: string, now: Date): Promise<void> {
      const live = await this.findActive(deckId, userId);
      if (live) {
        await db
          .update(memberships)
          .set({ role: 'owner', acceptedAt: live.acceptedAt ?? now })
          .where(eq(memberships.id, live.id));
        return;
      }
      await db
        .insert(memberships)
        .values({ deckId, userId, role: 'owner', invitedAt: now, acceptedAt: now });
    },

    async softDelete(id: string, now: Date): Promise<void> {
      await db
        .update(memberships)
        .set({ deletedAt: now })
        .where(and(eq(memberships.id, id), isNull(memberships.deletedAt)));
    },
  };
}

export type MembershipsRepo = ReturnType<typeof createMembershipsRepo>;
