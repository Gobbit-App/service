import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { type Db, itemReactions } from '@gobbit/db';
import type { ReactionKind, Reactions } from '@gobbit/shared/reactions';

export function createReactionsRepo(db: Db) {
  return {
    async add(itemId: string, userId: string, kind: ReactionKind): Promise<boolean> {
      const rows = await db
        .insert(itemReactions)
        .values({ itemId, userId, kind })
        .onConflictDoNothing()
        .returning({ itemId: itemReactions.itemId });

      return rows.length > 0;
    },

    async remove(itemId: string, userId: string, kind: ReactionKind): Promise<boolean> {
      const rows = await db
        .delete(itemReactions)
        .where(
          and(
            eq(itemReactions.itemId, itemId),
            eq(itemReactions.userId, userId),
            eq(itemReactions.kind, kind),
          ),
        )
        .returning({ itemId: itemReactions.itemId });

      return rows.length > 0;
    },

    /** Items with no reactions are absent; a present item has both kinds, zeros included. */
    async statesFor(userId: string, itemIds: string[]): Promise<Map<string, Reactions>> {
      const states = new Map<string, Reactions>();

      if (itemIds.length === 0) {
        return states;
      }

      const rows = await db
        .select({
          itemId: itemReactions.itemId,
          kind: itemReactions.kind,
          count: count(),
          mine: sql<boolean>`bool_or(${eq(itemReactions.userId, userId)})`,
        })
        .from(itemReactions)
        .where(inArray(itemReactions.itemId, itemIds))
        .groupBy(itemReactions.itemId, itemReactions.kind);

      for (const row of rows) {
        const state = states.get(row.itemId) ?? {
          like: { count: 0, mine: false },
          useful: { count: 0, mine: false },
        };
        state[row.kind] = { count: row.count, mine: row.mine };
        states.set(row.itemId, state);
      }

      return states;
    },
  };
}

export type ReactionsRepo = ReturnType<typeof createReactionsRepo>;
