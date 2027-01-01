import { and, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import type { DeckKind, MemberRole } from '@gobbit/shared';
import {
  deckDomains,
  decks,
  displayNameSql,
  memberships,
  users,
  type DeckDomainRow,
  type DeckRow,
  type DbExecutor,
} from '@gobbit/db';

/** Stored slug of a personal deck (Phase 3B). Internal: clients only ever see `me`. */
export function personalDeckSlug(accountId: string): string {
  return `personal-${accountId}`;
}

/** 062: a deck row with its custom domain, read by one left join (no query per deck). */
export type DeckWithDomain = DeckRow & { domain?: DeckDomainRow | null };
const withDomain = <T extends { deck: DeckRow; domain: DeckDomainRow | null }>(r: T) => ({
  ...r.deck,
  domain: r.domain,
});

export function createDecksRepo(db: DbExecutor) {
  const selectWithDomain = () =>
    db
      .select({ deck: decks, domain: deckDomains })
      .from(decks)
      .leftJoin(deckDomains, eq(deckDomains.deckId, decks.id));

  async function listByOwner(accountId: string): Promise<DeckWithDomain[]> {
    const rows = await selectWithDomain()
      .where(and(eq(decks.ownerAccountId, accountId), isNull(decks.deletedAt)))
      .orderBy(decks.createdAt, decks.id);
    return rows.map(withDomain);
  }

  async function findDefaultForAccount(accountId: string): Promise<DeckRow | null> {
    const [row] = await db
      .select()
      .from(decks)
      .where(
        and(
          eq(decks.ownerAccountId, accountId),
          eq(decks.isDefault, true),
          isNull(decks.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  return {
    listByOwner,

    /** Admin deck picker (055); shortcut: capped at 200, add a search when communal decks outgrow it. */
    async listLiveCommunal(
      kinds: ('communal' | 'shared')[] = ['communal'],
    ): Promise<{ id: string; name: string; slug: string }[]> {
      return db
        .select({ id: decks.id, name: decks.name, slug: decks.slug })
        .from(decks)
        .where(and(inArray(decks.kind, kinds), isNull(decks.deletedAt)))
        .orderBy(decks.name, decks.id)
        .limit(200);
    },

    /** D578: waiting decks (no owner account) with their live accepted members; no addresses. */
    async listWaitingWithMembers() {
      const rows = await db
        .select({
          deckId: decks.id,
          name: decks.name,
          slug: decks.slug,
          waitingSince: decks.ownerWaitingSince,
          userId: users.id,
          memberName: displayNameSql(),
          role: memberships.role,
          joinedAt: memberships.acceptedAt,
        })
        .from(decks)
        .leftJoin(
          memberships,
          and(
            eq(memberships.deckId, decks.id),
            isNotNull(memberships.acceptedAt),
            isNull(memberships.deletedAt),
          ),
        )
        .leftJoin(users, and(eq(users.id, memberships.userId), isNull(users.deletedAt)))
        .where(and(isNull(decks.ownerAccountId), isNull(decks.deletedAt)))
        .orderBy(decks.ownerWaitingSince, decks.id, memberships.acceptedAt);
      const byDeck = new Map<
        string,
        {
          deckId: string;
          name: string;
          slug: string;
          waitingSince: Date;
          members: { userId: string; name: string; role: MemberRole; joinedAt: Date }[];
        }
      >();
      for (const r of rows) {
        let d = byDeck.get(r.deckId);
        if (!d) {
          d = {
            deckId: r.deckId,
            name: r.name,
            slug: r.slug,
            waitingSince: r.waitingSince!,
            members: [],
          };
          byDeck.set(r.deckId, d);
        }
        if (r.userId && r.joinedAt) {
          d.members.push({
            userId: r.userId,
            name: r.memberName,
            role: r.role as MemberRole,
            joinedAt: r.joinedAt,
          });
        }
      }
      return [...byDeck.values()];
    },

    /**
     * D33: decks the user's account owns (implicit owner) ∪ decks with an accepted membership.
     * `heldRole` is the stored role: pass it through `roleInForce` before using it (D721).
     */
    async listForUser(
      userId: string,
      accountId: string,
    ): Promise<{ deck: DeckWithDomain; heldRole: MemberRole }[]> {
      const owned = await listByOwner(accountId);
      const sharedRows = await db
        .select({ deck: decks, domain: deckDomains, role: memberships.role })
        .from(memberships)
        .innerJoin(decks, eq(decks.id, memberships.deckId))
        .leftJoin(deckDomains, eq(deckDomains.deckId, decks.id))
        .where(
          and(
            eq(memberships.userId, userId),
            isNotNull(memberships.acceptedAt),
            isNull(memberships.deletedAt),
            isNull(decks.deletedAt),
            or(isNull(decks.ownerAccountId), ne(decks.ownerAccountId, accountId)),
          ),
        );
      const shared = sharedRows.map((r) => ({ deck: withDomain(r), heldRole: r.role }));
      return [...owned.map((deck) => ({ deck, heldRole: 'owner' as const })), ...shared].sort(
        (a, b) =>
          a.deck.createdAt.getTime() - b.deck.createdAt.getTime() ||
          a.deck.id.localeCompare(b.deck.id),
      );
    },

    /** One query: kind of each deck id (item DTO creators, D421). */
    async kindsByIds(ids: string[]): Promise<Map<string, DeckKind>> {
      if (ids.length === 0) return new Map();
      const rows = await db
        .select({ id: decks.id, kind: decks.kind })
        .from(decks)
        .where(inArray(decks.id, ids));
      return new Map(rows.map((r) => [r.id, r.kind]));
    },

    async findById(id: string): Promise<DeckWithDomain | null> {
      const [row] = await selectWithDomain()
        .where(and(eq(decks.id, id), isNull(decks.deletedAt)))
        .limit(1);
      return row ? withDomain(row) : null;
    },

    async findBySlug(slug: string): Promise<DeckWithDomain | null> {
      const [row] = await selectWithDomain()
        .where(and(eq(decks.slug, slug), isNull(decks.deletedAt)))
        .limit(1);
      return row ? withDomain(row) : null;
    },

    findDefaultForAccount,

    /**
     * Phase 3B: inserts the personal deck if the account has none. Without a conflict
     * target, so a blocking slug collision also does nothing (the read below then fails
     * and the caller surfaces the error); a caught unique violation would abort the tx.
     */
    async ensureDefault(v: { accountId: string; name: string }): Promise<DeckRow> {
      await db
        .insert(decks)
        .values({
          kind: 'personal',
          slug: personalDeckSlug(v.accountId),
          name: v.name,
          isPublic: false,
          isDefault: true,
          // D192: the owner's own shares land directly in their personal deck.
          autoPublishShares: true,
          ownerAccountId: v.accountId,
        })
        .onConflictDoNothing();
      const row = await findDefaultForAccount(v.accountId);
      if (!row) {
        throw new Error(`Personal deck for account ${v.accountId} could not be ensured`);
      }
      return row;
    },

    async create(v: {
      kind: DeckKind;
      slug: string;
      name: string;
      isPublic: boolean;
      ownerAccountId: string;
    }): Promise<DeckRow> {
      const [row] = await db.insert(decks).values(v).returning();
      return row;
    },

    async update(
      id: string,
      patch: {
        name?: string;
        slug?: string;
        isPublic?: boolean;
        autoPublishShares?: boolean;
        language?: 'en' | 'he';
        surveysPublic?: boolean;
      },
    ): Promise<DeckWithDomain> {
      const [row] = await db.update(decks).set(patch).where(eq(decks.id, id)).returning();
      if (!row) {
        throw new Error(`Deck ${id} not found`);
      }
      const [d] = await db.select().from(deckDomains).where(eq(deckDomains.deckId, id)).limit(1);
      return { ...row, domain: d ?? null };
    },

    /** D576: row-locks a live deck for an ownership change. */
    async lockLive(id: string): Promise<DeckRow | null> {
      const [row] = await db
        .select()
        .from(decks)
        .where(and(eq(decks.id, id), isNull(decks.deletedAt)))
        .for('update')
        .limit(1);
      return row ?? null;
    },

    /** D576/D577: a new owner account, or none while the deck waits (`waitingSince` set). */
    async setOwner(id: string, accountId: string | null, waitingSince: Date | null): Promise<void> {
      await db
        .update(decks)
        .set({ ownerAccountId: accountId, ownerWaitingSince: waitingSince })
        .where(eq(decks.id, id));
    },

    /** D50: soft delete; the partial unique index frees the slug for reuse. */
    async softDelete(id: string, now: Date = new Date()): Promise<boolean> {
      const rows = await db
        .update(decks)
        .set({ deletedAt: now })
        .where(and(eq(decks.id, id), isNull(decks.deletedAt)))
        .returning({ id: decks.id });
      return rows.length > 0;
    },
  };
}

export type DecksRepo = ReturnType<typeof createDecksRepo>;
