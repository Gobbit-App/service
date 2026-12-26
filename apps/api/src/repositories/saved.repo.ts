import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import type { CursorData } from '@gobbit/shared';
import { SAVED_LABELS, type SavedLabel } from '@gobbit/shared/saved';
import { favorites, itemReactions, items, type DbExecutor } from '@gobbit/db';
import {
  byRole,
  itemHasVisibleCategory,
  itemRevealedWhere,
  type DeckRole,
} from '../access/visibility';

export function createSavedRepo(db: DbExecutor) {
  return {
    /** The caller's saved cards the given decks let them read, newest mark first (D669, D670). */
    async list(
      userId: string,
      decksIn: DeckRole[],
      q: { label?: SavedLabel; cursor?: CursorData; limit: number },
    ) {
      // `byRole` with no decks filters nothing.
      if (decksIn.length === 0) return [];

      // The ::text casts keep the union from resolving the literal to the reaction enum.
      const marks = unionAll(
        db
          .select({
            itemId: favorites.itemId,
            label: sql<SavedLabel>`'favorite'::text`.as('label'),
            createdAt: favorites.createdAt,
          })
          .from(favorites)
          .where(eq(favorites.userId, userId)),
        db
          .select({
            itemId: itemReactions.itemId,
            label: sql<SavedLabel>`${itemReactions.kind}::text`.as('label'),
            createdAt: itemReactions.createdAt,
          })
          .from(itemReactions)
          .where(eq(itemReactions.userId, userId)),
      ).as('marks');

      const ofLabel = q.label ? sql` filter (where ${marks.label} = ${q.label})` : sql``;
      const latest = sql`max(${marks.createdAt})${ofLabel}`;
      const marked = db
        .select({
          itemId: marks.itemId,
          labels: sql<SavedLabel[]>`array_agg(${marks.label})`.as('labels'),
          markedAt: sql<Date>`${latest}`.mapWith(favorites.createdAt).as('marked_at'),
        })
        .from(marks)
        .groupBy(marks.itemId)
        .having(sql`${latest} is not null`)
        .as('marked');

      const rows = await db
        .select({
          itemId: items.id,
          deckId: items.deckId,
          title: items.title,
          type: items.type,
          labels: marked.labels,
          markedAt: marked.markedAt,
        })
        .from(marked)
        .innerJoin(items, eq(items.id, marked.itemId))
        .where(
          and(
            eq(items.status, 'published'),
            isNull(items.deletedAt),
            byRole(decksIn, items.deckId, (role) =>
              and(itemHasVisibleCategory(role), itemRevealedWhere(role)),
            ),
            q.cursor
              ? sql`(${marked.markedAt}, ${items.id}) < (${q.cursor.createdAt}::timestamptz, ${q.cursor.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(marked.markedAt), desc(items.id))
        .limit(q.limit);

      return rows.map((row) => ({
        ...row,
        labels: SAVED_LABELS.filter((label) => row.labels.includes(label)),
      }));
    },
  };
}

export type SavedRepo = ReturnType<typeof createSavedRepo>;
