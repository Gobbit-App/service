import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { MemberRole } from '@gobbit/shared';
import {
  deckInvites,
  decks,
  magicLinks,
  memberships,
  type DbExecutor,
  type DeckInviteRow,
} from '@gobbit/db';

const open = and(isNull(deckInvites.convertedAt), isNull(deckInvites.cancelledAt));

export type DeckInviteInput = {
  deckId: string;
  email: string;
  role: MemberRole;
  invitedBy: string | null;
  invitedByEmail: boolean;
  expiresAt: Date;
};

export type ConvertedInvite = {
  inviteId: string;
  membershipId: string | null;
  outcome: 'converted' | 'skipped';
  reason?: 'already_member' | 'deck_gone';
};

/** D503: invites to addresses with no account. `email` must already be lowercased. */
export function createDeckInvitesRepo(db: DbExecutor) {
  return {
    /** Inserts, or re-invites the live row (D509); `wasExpired` tells whether it had lapsed. */
    async upsert(
      tx: DbExecutor,
      v: DeckInviteInput & { now?: Date },
    ): Promise<{ invite: DeckInviteRow; wasExpired: boolean }> {
      const { now = new Date(), ...values } = v;
      const [prev] = await tx
        .select({ expiresAt: deckInvites.expiresAt })
        .from(deckInvites)
        .where(and(eq(deckInvites.deckId, v.deckId), eq(deckInvites.email, v.email), open))
        .for('update');
      const [invite] = await tx
        .insert(deckInvites)
        .values(values)
        .onConflictDoUpdate({
          target: [deckInvites.deckId, deckInvites.email],
          targetWhere: sql`converted_at is null and cancelled_at is null`,
          set: {
            role: v.role,
            invitedBy: v.invitedBy,
            invitedByEmail: v.invitedByEmail,
            invitedAt: now,
            expiresAt: v.expiresAt,
          },
        })
        .returning();
      return { invite, wasExpired: !!prev && prev.expiresAt <= now };
    },

    /** Ride-along insert (PR 2): null when a live invite already exists. */
    async insertIfAbsent(tx: DbExecutor, v: DeckInviteInput): Promise<DeckInviteRow | null> {
      const [row] = await tx.insert(deckInvites).values(v).onConflictDoNothing().returning();
      return row ?? null;
    },

    /** D532: a resend renews only an open row; null when it is closed. */
    async renew(tx: DbExecutor, id: string, expiresAt: Date): Promise<DeckInviteRow | null> {
      const [row] = await tx
        .update(deckInvites)
        .set({ expiresAt })
        .where(and(eq(deckInvites.id, id), open))
        .returning();
      return row ?? null;
    },

    async findById(id: string): Promise<DeckInviteRow | null> {
      const [row] = await db.select().from(deckInvites).where(eq(deckInvites.id, id)).limit(1);
      return row ?? null;
    },

    async lockById(tx: DbExecutor, id: string): Promise<DeckInviteRow | null> {
      const [row] = await tx.select().from(deckInvites).where(eq(deckInvites.id, id)).for('update');
      return row ?? null;
    },

    /** Open rows only; null when unknown, another deck's, converted or already cancelled. */
    async cancel(
      tx: DbExecutor,
      v: { deckId: string; inviteId: string; actorId: string; now?: Date },
    ): Promise<DeckInviteRow | null> {
      const [row] = await tx
        .update(deckInvites)
        .set({ cancelledAt: v.now ?? new Date(), cancelledBy: v.actorId })
        .where(and(eq(deckInvites.id, v.inviteId), eq(deckInvites.deckId, v.deckId), open))
        .returning();
      return row ?? null;
    },

    /** D504/D533: open invites of the address become pending memberships of `userId`. */
    async convertForAddress(
      tx: DbExecutor,
      v: { email: string; userId: string; now: Date },
    ): Promise<ConvertedInvite[]> {
      const rows = await tx
        .select({ invite: deckInvites, deckDeletedAt: decks.deletedAt })
        .from(deckInvites)
        .innerJoin(decks, eq(decks.id, deckInvites.deckId))
        .where(and(eq(deckInvites.email, v.email), open))
        .orderBy(asc(deckInvites.invitedAt))
        .for('update', { of: deckInvites });
      const out: ConvertedInvite[] = [];
      for (const { invite, deckDeletedAt } of rows) {
        if (deckDeletedAt) {
          out.push({
            inviteId: invite.id,
            membershipId: null,
            outcome: 'skipped',
            reason: 'deck_gone',
          });
          continue;
        }
        const [m] = await tx
          .insert(memberships)
          .values({
            deckId: invite.deckId,
            userId: v.userId,
            role: invite.role,
            invitedBy: invite.invitedBy,
            invitedByEmail: invite.invitedByEmail,
            invitedAt: invite.invitedAt,
            expiresAt: invite.expiresAt,
          })
          .onConflictDoNothing()
          .returning({ id: memberships.id });
        const membershipId = m?.id ?? null;
        await tx
          .update(deckInvites)
          .set({ convertedAt: v.now, membershipId })
          .where(eq(deckInvites.id, invite.id));
        if (membershipId) {
          await tx
            .update(magicLinks)
            .set({ membershipId })
            .where(
              and(
                eq(magicLinks.deckInviteId, invite.id),
                eq(magicLinks.purpose, 'invite'),
                isNull(magicLinks.usedAt),
              ),
            );
        }
        out.push(
          membershipId
            ? { inviteId: invite.id, membershipId, outcome: 'converted' }
            : { inviteId: invite.id, membershipId, outcome: 'skipped', reason: 'already_member' },
        );
      }
      return out;
    },

    listForDeck(deckId: string): Promise<DeckInviteRow[]> {
      return db
        .select()
        .from(deckInvites)
        .where(and(eq(deckInvites.deckId, deckId), open))
        .orderBy(asc(deckInvites.invitedAt));
    },

    /** D512: unexpired open invites on live decks, newest first; the caller checks the inviter (D531). */
    async waitingFor(email: string, now: Date): Promise<DeckInviteRow[]> {
      const rows = await db
        .select({ invite: deckInvites })
        .from(deckInvites)
        .innerJoin(decks, eq(decks.id, deckInvites.deckId))
        .where(
          and(
            eq(deckInvites.email, email),
            open,
            gt(deckInvites.expiresAt, now),
            isNull(decks.deletedAt),
          ),
        )
        .orderBy(desc(deckInvites.invitedAt));
      return rows.map((r) => r.invite);
    },
  };
}

export type DeckInvitesRepo = ReturnType<typeof createDeckInvitesRepo>;
