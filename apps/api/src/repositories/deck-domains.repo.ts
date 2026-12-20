import { asc, eq, sql } from 'drizzle-orm';
import {
  deckDomains,
  decks,
  type DbExecutor,
  type DeckDomainRow,
  type DeckRow,
  type deckDomainStatuses,
} from '@gobbit/db';

export type DeckDomainInput = typeof deckDomains.$inferInsert;
export type DeckDomainStatus = (typeof deckDomainStatuses)[number];
export type DeckDomainWithDeck = DeckDomainRow & {
  deckSlug: string;
  deckName: string;
  deckKind: DeckRow['kind'];
};

export function createDeckDomainsRepo(db: DbExecutor) {
  const withDeck = () =>
    db
      .select({
        domain: deckDomains,
        deckSlug: decks.slug,
        deckName: decks.name,
        deckKind: decks.kind,
      })
      .from(deckDomains)
      .innerJoin(decks, eq(decks.id, deckDomains.deckId));
  const flat = (r: {
    domain: DeckDomainRow;
    deckSlug: string;
    deckName: string;
    deckKind: DeckRow['kind'];
  }) => ({
    ...r.domain,
    deckSlug: r.deckSlug,
    deckName: r.deckName,
    deckKind: r.deckKind,
  });

  return {
    async insert(row: DeckDomainInput): Promise<DeckDomainRow> {
      const [created] = await db.insert(deckDomains).values(row).returning();
      return created!;
    },

    async findById(id: string): Promise<DeckDomainRow | null> {
      const [row] = await db.select().from(deckDomains).where(eq(deckDomains.id, id)).limit(1);
      return row ?? null;
    },

    async findByDeck(deckId: string): Promise<DeckDomainRow | null> {
      const [row] = await db
        .select()
        .from(deckDomains)
        .where(eq(deckDomains.deckId, deckId))
        .limit(1);
      return row ?? null;
    },

    /** `hostname` must already be normalised (lowercase). */
    async findByHostname(hostname: string): Promise<DeckDomainRow | null> {
      const [row] = await db
        .select()
        .from(deckDomains)
        .where(eq(deckDomains.hostname, hostname))
        .limit(1);
      return row ?? null;
    },

    async listWithDeck(): Promise<DeckDomainWithDeck[]> {
      return (await withDeck().orderBy(asc(deckDomains.hostname))).map(flat);
    },

    async listByStatus(status: DeckDomainStatus): Promise<DeckDomainRow[]> {
      return db
        .select()
        .from(deckDomains)
        .where(eq(deckDomains.status, status))
        .orderBy(asc(deckDomains.checkedAt));
    },

    /** Always stamps `checked_at`; `status_changed_at` moves only when the status differs. */
    async updateStatus(id: string, status: DeckDomainStatus): Promise<DeckDomainRow | null> {
      const [row] = await db
        .update(deckDomains)
        .set({
          status,
          statusChangedAt: sql`case when ${deckDomains.status} = ${status} then ${deckDomains.statusChangedAt} else now() end`,
          checkedAt: sql`now()`,
          updatedAt: sql`now()`,
        })
        .where(eq(deckDomains.id, id))
        .returning();
      return row ?? null;
    },

    async setProviderId(id: string, providerId: string): Promise<void> {
      await db
        .update(deckDomains)
        .set({ providerId, updatedAt: sql`now()` })
        .where(eq(deckDomains.id, id));
    },

    async delete(id: string): Promise<void> {
      await db.delete(deckDomains).where(eq(deckDomains.id, id));
    },
  };
}

export type DeckDomainsRepo = ReturnType<typeof createDeckDomainsRepo>;
