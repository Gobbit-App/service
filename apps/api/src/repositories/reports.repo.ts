import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  max,
  min,
  ne,
  sql,
} from 'drizzle-orm';
import { cardReports, decks, displayNameSql, items, users, type DbExecutor } from '@gobbit/db';
import type { MemberRole } from '@gobbit/shared';
import type { ReportInput, ReportState } from '@gobbit/shared/reports';
import {
  byRole,
  itemHasVisibleCategory,
  itemRevealedWhere,
  type DeckRole,
} from '../access/visibility';

export type ReportRow = typeof cardReports.$inferSelect;

type NewReport = ReportInput & { deckId: string; itemId: string };

const open = eq(cardReports.state, 'open');
const openOfMember = (itemId: string, userId: string) =>
  and(eq(cardReports.itemId, itemId), eq(cardReports.reporterUserId, userId), open);
const openInDeck = (deckId: string) => and(eq(cardReports.deckId, deckId), open);
// a submit racing a removal can leave an open report behind; it must not reach the curators
const live = and(eq(items.status, 'published'), isNull(items.deletedAt));

export function createReportsRepo(db: DbExecutor) {
  return {
    async findOpenByMember(itemId: string, userId: string): Promise<ReportRow | null> {
      const [row] = await db.select().from(cardReports).where(openOfMember(itemId, userId));
      return row ?? null;
    },

    /** D631: one open report per member per card. */
    async upsertOpen(v: NewReport & { reporterUserId: string }): Promise<ReportRow> {
      const [row] = await db
        .insert(cardReports)
        .values(v)
        .onConflictDoUpdate({
          target: [cardReports.itemId, cardReports.reporterUserId],
          // the index predicate, as literals: a bound parameter would not match the partial index
          targetWhere: sql`state = 'open' and reporter_user_id is not null`,
          set: { reason: v.reason, note: v.note },
        })
        .returning();
      return row!;
    },

    async deleteOpenByMember(itemId: string, userId: string): Promise<boolean> {
      const rows = await db
        .delete(cardReports)
        .where(openOfMember(itemId, userId))
        .returning({ id: cardReports.id });
      return rows.length > 0;
    },

    /** D637: `oldest` dates the `Retry-After` of the daily cap. */
    async countCreatedSince(
      reporterId: string,
      since: Date,
    ): Promise<{ count: number; oldest: Date | null }> {
      const [row] = await db
        .select({ count: count(), oldest: min(cardReports.createdAt) })
        .from(cardReports)
        .where(and(eq(cardReports.reporterUserId, reporterId), gt(cardReports.createdAt, since)));
      return row!;
    },

    async countVisitorSince(deckId: string, since: Date): Promise<number> {
      const [row] = await db
        .select({ count: count() })
        .from(cardReports)
        .where(
          and(
            eq(cardReports.deckId, deckId),
            eq(cardReports.fromVisitor, true),
            gt(cardReports.createdAt, since),
          ),
        );
      return row!.count;
    },

    async insertVisitor(v: NewReport): Promise<string> {
      const [row] = await db
        .insert(cardReports)
        .values({ ...v, fromVisitor: true })
        .returning({ id: cardReports.id });
      return row!.id;
    },

    /**
     * Open reports grouped by card: the `limit` cards with the newest report, each card's reports
     * newest first. Ask for one card more than shown to learn whether the list is truncated.
     * `name` is null for a visitor and for an erased member.
     */
    async listOpenByDeck(deckId: string, limit: number) {
      const cards = await db
        .select({ id: items.id, title: items.title, type: items.type })
        .from(cardReports)
        .innerJoin(items, eq(items.id, cardReports.itemId))
        .where(and(openInDeck(deckId), live))
        .groupBy(items.id)
        .orderBy(desc(max(cardReports.createdAt)), asc(items.id))
        .limit(limit);
      if (cards.length === 0) return [];

      const rows = await db
        .select({
          itemId: cardReports.itemId,
          id: cardReports.id,
          reason: cardReports.reason,
          note: cardReports.note,
          createdAt: cardReports.createdAt,
          fromVisitor: cardReports.fromVisitor,
          name: displayNameSql(),
        })
        .from(cardReports)
        .leftJoin(users, eq(users.id, cardReports.reporterUserId))
        .where(
          and(
            openInDeck(deckId),
            inArray(
              cardReports.itemId,
              cards.map((c) => c.id),
            ),
          ),
        )
        .orderBy(desc(cardReports.createdAt), asc(cardReports.id));

      const byItem = new Map<string, typeof rows>();
      for (const row of rows) {
        const group = byItem.get(row.itemId);
        if (group) group.push(row);
        else byItem.set(row.itemId, [row]);
      }

      // a card whose reports closed between the two reads drops out
      return cards.flatMap((item) => {
        const reports = byItem.get(item.id);
        return reports ? [{ item, latestAt: reports[0]!.createdAt, reports }] : [];
      });
    },

    async countOpenCards(deckId: string): Promise<number> {
      const [row] = await db
        .select({ count: countDistinct(cardReports.itemId) })
        .from(cardReports)
        .innerJoin(items, eq(items.id, cardReports.itemId))
        .where(and(openInDeck(deckId), live));
      return row!.count;
    },

    /** Runs on the caller's transaction, so a removal closes its reports atomically (D636). */
    async closeOpenForItem(
      tx: DbExecutor,
      itemId: string,
      state: Exclude<ReportState, 'open'>,
      closedBy: string | null,
    ): Promise<{ id: string; reporterUserId: string | null; fromVisitor: boolean }[]> {
      return await tx
        .update(cardReports)
        .set({ state, closedByUserId: closedBy, closedAt: sql`now()` })
        .where(and(eq(cardReports.itemId, itemId), open))
        .returning({
          id: cardReports.id,
          reporterUserId: cardReports.reporterUserId,
          fromVisitor: cardReports.fromVisitor,
        });
    },

    /** D639: whether `role` can read the published card, as `listFixedForMember` requires. */
    async isReadable(itemId: string, role: MemberRole): Promise<boolean> {
      const rows = await db
        .select({ id: items.id })
        .from(items)
        .where(
          and(eq(items.id, itemId), live, itemHasVisibleCategory(role), itemRevealedWhere(role)),
        );
      return rows.length > 0;
    },

    /** D639: fixed reports on cards the member can still read, newest first. */
    async listFixedForMember(userId: string, decksIn: DeckRole[], since: Date, limit: number) {
      if (decksIn.length === 0) return [];
      return await db
        .select({
          reportId: cardReports.id,
          itemId: items.id,
          deckSlug: decks.slug,
          title: items.title,
          closedAt: sql<Date>`${cardReports.closedAt}`.mapWith(cardReports.closedAt),
        })
        .from(cardReports)
        .innerJoin(items, eq(items.id, cardReports.itemId))
        .innerJoin(decks, eq(decks.id, items.deckId))
        .where(
          and(
            eq(cardReports.reporterUserId, userId),
            eq(cardReports.state, 'fixed'),
            gt(cardReports.closedAt, since),
            live,
            byRole(decksIn, items.deckId, (role) =>
              and(itemHasVisibleCategory(role), itemRevealedWhere(role)),
            ),
          ),
        )
        .orderBy(desc(cardReports.closedAt), asc(cardReports.id))
        .limit(limit);
    },

    /** Account export: the person's own reports, whatever they can read now. */
    async listMadeByMember(userId: string) {
      return await db
        .select({
          itemId: cardReports.itemId,
          deckSlug: decks.slug,
          reason: cardReports.reason,
          note: cardReports.note,
          state: cardReports.state,
          createdAt: cardReports.createdAt,
          closedAt: cardReports.closedAt,
        })
        .from(cardReports)
        .innerJoin(decks, eq(decks.id, cardReports.deckId))
        .where(eq(cardReports.reporterUserId, userId))
        .orderBy(asc(cardReports.createdAt), asc(cardReports.id));
    },

    async pruneClosedBefore(at: Date): Promise<number> {
      const rows = await db
        .delete(cardReports)
        .where(and(ne(cardReports.state, 'open'), lt(cardReports.closedAt, at)))
        .returning({ id: cardReports.id });
      return rows.length;
    },
  };
}

export type ReportsRepo = ReturnType<typeof createReportsRepo>;
