import type { CardCover } from '@gobbit/shared/card-cover';
import {
  and,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  categories,
  eventCards,
  favorites,
  ingestJobs,
  itemCategories,
  itemColumns,
  itemEvents,
  items,
  linkChecks,
  type DbExecutor,
  type DbTx,
  type ItemRow,
} from '@gobbit/db';
import { itemTypes } from '@gobbit/shared/enums';
import { isCheckable } from '@gobbit/shared/last-checked';
import { LINK_BEARING_TYPES } from '@gobbit/shared/links';
import type {
  CursorData,
  Entities,
  ItemStatus,
  ItemType,
  MemberRole,
  SourceKind,
} from '@gobbit/shared';
import {
  canSeePrivate,
  itemHasVisibleCategory,
  itemRevealedWhere,
  visibleCategoriesWhere,
} from '../access/visibility';
import type { ItemEventInput } from '../events/item-event';
import { insertItemEvents } from './item-events.repo';

/** Filters shared by the live list and the deleted listing (D132). */
interface ItemListFilters {
  role: MemberRole | null;
  deckId: string;
  type?: ItemType;
  categoryId?: string;
  /** Only items this user has favorited (P3 favorites view). */
  favoriteOf?: string;
  /** D191: only proposals whose ingest job carries this client label (an import's label). */
  clientLabel?: string;
  /** D292: also list reminders before their reveal time (deleted listing, Upcoming). */
  includeHidden?: boolean;
}

/** Writes another module adds to an items transaction. */
export type InTx = (tx: DbTx) => Promise<void>;

/** A card as a share summary names it (`findRefsByIds`). */
export type ItemRef = Pick<ItemRow, 'id' | 'title' | 'deletedAt' | 'type'> & {
  event: { startsAt: Date; allDay: boolean; timeZone: string } | null;
};

/** Runs each defined hook in order inside the same transaction; undefined when there are none. */
export function composeInTx(...hooks: (InTx | undefined)[]): InTx | undefined {
  const defined = hooks.filter((h): h is InTx => h !== undefined);
  if (defined.length === 0) return undefined;
  return async (tx) => {
    for (const hook of defined) await hook(tx);
  };
}

export function createItemsRepo(db: DbExecutor) {
  function filterConditions(q: ItemListFilters): SQL[] {
    const conditions: SQL[] = [eq(items.deckId, q.deckId)];

    if (q.type) {
      conditions.push(eq(items.type, q.type));
    }

    if (!canSeePrivate(q.role)) {
      conditions.push(itemHasVisibleCategory(q.role));
    }

    if (!q.includeHidden) {
      conditions.push(itemRevealedWhere(q.role));
    }

    if (q.categoryId) {
      conditions.push(
        exists(
          db
            .select()
            .from(itemCategories)
            .where(
              and(eq(itemCategories.itemId, items.id), eq(itemCategories.categoryId, q.categoryId)),
            ),
        ),
      );
    }

    if (q.favoriteOf) {
      conditions.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(favorites)
            .where(and(eq(favorites.itemId, items.id), eq(favorites.userId, q.favoriteOf))),
        ),
      );
    }

    if (q.clientLabel !== undefined) {
      conditions.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(ingestJobs)
            .where(
              and(eq(ingestJobs.resultItemId, items.id), eq(ingestJobs.clientLabel, q.clientLabel)),
            ),
        ),
      );
    }

    return conditions;
  }

  return {
    async create(
      v: {
        deckId: string;
        type: ItemType;
        status: ItemStatus;
        title: string;
        body: string;
        payload: Record<string, unknown>;
        entities?: Entities;
        sourceUrl: string | null;
        cover?: CardCover | null;
        sourceKind: SourceKind;
        verifiedAt: Date | null;
        lastCheckedAt?: Date;
        createdBy: string;
      },
      categoryIds: string[],
      /** D187: logged in the same transaction. */
      events: readonly ItemEventInput[] = [],
      /** Extra work in the same transaction (e.g. D359 event notices). */
      inTx?: (tx: DbTx, item: ItemRow) => Promise<void>,
    ): Promise<ItemRow> {
      return await db.transaction(async (tx) => {
        const [item] = await tx.insert(items).values(v).returning(itemColumns);

        if (categoryIds.length > 0) {
          await tx.insert(itemCategories).values(
            categoryIds.map((categoryId) => ({
              categoryId,
              itemId: item.id,
              deckId: v.deckId,
            })),
          );
        }

        await insertItemEvents(tx, item, events);
        if (inTx) await inTx(tx, item);
        return item;
      });
    },

    async findById(id: string): Promise<ItemRow | null> {
      const [item] = await db
        .select(itemColumns)
        .from(items)
        .where(and(eq(items.id, id), isNull(items.deletedAt)))
        .limit(1);

      return item ?? null;
    },

    /**
     * D38: false when every category of the item is hidden from `role` (→ 404). Anonymous readers
     * never see a reminder (D292); members' reveal rule is the service's (it needs the user).
     */
    async isVisibleTo(id: string, role: MemberRole | null): Promise<boolean> {
      if (canSeePrivate(role)) return true;
      const [row] = await db
        .select({ id: items.id })
        .from(items)
        .where(
          and(
            eq(items.id, id),
            itemHasVisibleCategory(role),
            role === null ? itemRevealedWhere(role) : undefined,
          ),
        )
        .limit(1);
      return row !== undefined;
    },

    async list(
      q: ItemListFilters & { status: ItemStatus; cursor?: CursorData; limit: number },
    ): Promise<ItemRow[]> {
      const conditions = [
        ...filterConditions(q),
        eq(items.status, q.status),
        isNull(items.deletedAt),
      ];

      if (q.cursor) {
        conditions.push(
          sql`(${items.createdAt}, ${items.id}) < (${q.cursor.createdAt}::timestamptz, ${q.cursor.id}::uuid)`,
        );
      }

      return await db
        .select(itemColumns)
        .from(items)
        .where(and(...conditions))
        .orderBy(desc(items.createdAt), desc(items.id))
        .limit(q.limit);
    },

    /**
     * D292: reminders not revealed yet, soonest reveal first; `createdBy` narrows to one author
     * (members without private access see only their own). Cursor = `(revealAt, id)` of the last
     * row of the previous page.
     */
    async listUpcoming(
      q: ItemListFilters & {
        createdBy?: string;
        /** Proposals are listed only for reviewers, or the caller's own (D96). */
        proposalsOf: 'all' | string;
        after?: { revealAt: string; id: string };
        limit: number;
      },
    ): Promise<ItemRow[]> {
      const conditions = [
        ...filterConditions({ ...q, includeHidden: true }),
        eq(items.type, 'reminder'),
        isNull(items.deletedAt),
        sql`${items.revealAt} > now()`,
      ];
      if (q.createdBy) conditions.push(eq(items.createdBy, q.createdBy));
      if (q.proposalsOf !== 'all') {
        conditions.push(
          sql`(${items.status} <> 'proposed' or ${items.createdBy} = ${q.proposalsOf})`,
        );
      }
      if (q.after) {
        conditions.push(
          sql`(${items.revealAt}, ${items.id}) > (${q.after.revealAt}::timestamptz, ${q.after.id}::uuid)`,
        );
      }

      return await db
        .select(itemColumns)
        .from(items)
        .where(and(...conditions))
        .orderBy(items.revealAt, items.id)
        .limit(q.limit);
    },

    /**
     * D165: published live link cards with an active (not dismissed) check flag, newest flag first.
     * Each row carries its `flaggedAt` for the cursor.
     */
    async listLinkFlagged(
      q: ItemListFilters & { after?: { flaggedAt: string; id: string }; limit: number },
    ): Promise<(ItemRow & { flaggedAt: Date })[]> {
      const conditions = [
        ...filterConditions(q),
        inArray(items.type, [...LINK_BEARING_TYPES]),
        eq(items.status, 'published'),
        isNull(items.deletedAt),
        inArray(linkChecks.status, ['dead', 'changed']),
        isNotNull(linkChecks.flaggedAt),
        isNull(linkChecks.dismissedAt),
      ];

      if (q.after) {
        conditions.push(
          sql`(${linkChecks.flaggedAt}, ${items.id}) < (${q.after.flaggedAt}::timestamptz, ${q.after.id}::uuid)`,
        );
      }

      const rows = await db
        .select({ ...itemColumns, flaggedAt: linkChecks.flaggedAt })
        .from(items)
        .innerJoin(linkChecks, eq(linkChecks.itemId, items.id))
        .where(and(...conditions))
        .orderBy(desc(linkChecks.flaggedAt), desc(items.id))
        .limit(q.limit);
      return rows.map((r) => ({ ...r, flaggedAt: r.flaggedAt! }));
    },

    /** 069: published cards last checked (else published) before `cutoff`, longest ago first. */
    async listToCheck(
      q: ItemListFilters & {
        cutoff: Date;
        after?: { since: string; id: string };
        limit: number;
      },
    ): Promise<ItemRow[]> {
      const since = sql`coalesce(${items.lastCheckedAt}, ${items.verifiedAt})`;
      const conditions = [
        ...filterConditions(q),
        inArray(items.type, itemTypes.filter(isCheckable)),
        eq(items.status, 'published'),
        isNull(items.deletedAt),
        sql`${since} < ${q.cutoff.toISOString()}::timestamptz`,
      ];

      if (q.after) {
        conditions.push(
          sql`(${since}, ${items.id}) > (${q.after.since}::timestamptz, ${q.after.id}::uuid)`,
        );
      }

      return await db
        .select(itemColumns)
        .from(items)
        .where(and(...conditions))
        .orderBy(since, items.id)
        .limit(q.limit);
    },

    /**
     * D163: writes `payload` only if the row still has `updatedAt` (no edit since it was read).
     * Returns the updated row, or null when the row changed or is gone.
     */
    async updatePayloadIf(
      id: string,
      updatedAt: Date,
      payload: Record<string, unknown>,
    ): Promise<ItemRow | null> {
      const [row] = await db
        .update(items)
        .set({ payload })
        .where(and(eq(items.id, id), eq(items.updatedAt, updatedAt), isNull(items.deletedAt)))
        .returning(itemColumns);
      return row ?? null;
    },

    /**
     * D163 backfill: live link cards with a remote `preview.image` and no stored copy, by id
     * (keyset after `afterId`).
     */
    async linkSnapshotCandidates(afterId: string | null, limit: number): Promise<ItemRow[]> {
      return db
        .select(itemColumns)
        .from(items)
        .where(
          and(
            inArray(items.type, [...LINK_BEARING_TYPES]),
            inArray(items.status, ['proposed', 'published']),
            isNull(items.deletedAt),
            sql`${items.payload} ->> 'url' is not null`,
            sql`${items.payload} #>> '{preview,image}' is not null`,
            sql`${items.payload} #>> '{preview,publicId}' is null`,
            afterId ? sql`${items.id} > ${afterId}` : undefined,
          ),
        )
        .orderBy(items.id)
        .limit(limit);
    },

    /**
     * D351 one-time pass: live link cards with text but no image, not yet looked at under
     * `rulesVersion` and without a member's "Remove photo", by id (keyset after `afterId`).
     * `memberEdited` flags cards whose payload a member ever edited: before 041 a removal left no
     * marker, so the pass skips those.
     */
    async linkImageBackfillCandidates(
      afterId: string | null,
      limit: number,
      rulesVersion: number,
    ): Promise<{ id: string; url: string; memberEdited: boolean }[]> {
      return db
        .select({
          id: items.id,
          url: sql<string>`${items.payload} ->> 'url'`,
          memberEdited: sql<boolean>`exists (
            select 1 from ${itemEvents} e
            where e.item_id = ${items}.id and e.kind = 'updated'
              and e.actor_user_id is not null and 'payload' = any(e.changes)
          )`,
        })
        .from(items)
        .where(
          and(
            eq(items.type, 'link'),
            inArray(items.status, ['proposed', 'published']),
            isNull(items.deletedAt),
            sql`coalesce(${items.payload} #>> '{preview,title}', ${items.payload} #>> '{preview,description}') is not null`,
            sql`${items.payload} #>> '{preview,image}' is null`,
            sql`${items.payload} #>> '{preview,publicId}' is null`,
            sql`coalesce((${items.payload} #>> '{preview,imageLookup}')::int, 0) < ${rulesVersion}`,
            sql`${items.payload} #>> '{preview,imageRemoved}' is null`,
            afterId ? sql`${items.id} > ${afterId}` : undefined,
          ),
        )
        .orderBy(items.id)
        .limit(limit);
    },

    /** D132: a row even when soft-deleted (undelete); callers decide what a deleted row means. */
    async findByIdIncludingDeleted(id: string): Promise<ItemRow | null> {
      const [item] = await db.select(itemColumns).from(items).where(eq(items.id, id)).limit(1);
      return item ?? null;
    },

    /** D196: id, title and deletion of several cards at once, soft-deleted ones included. */
    /** Share summaries (D196): title and state, plus the start of an event card (D377). */
    async findRefsByIds(ids: string[]): Promise<ItemRef[]> {
      if (ids.length === 0) return [];
      const rows = await db
        .select({
          id: items.id,
          title: items.title,
          deletedAt: items.deletedAt,
          type: items.type,
          startsAt: eventCards.startsAt,
          allDay: eventCards.allDay,
          timeZone: eventCards.timeZone,
        })
        .from(items)
        .leftJoin(eventCards, eq(eventCards.itemId, items.id))
        .where(inArray(items.id, ids));
      return rows.map(({ startsAt, allDay, timeZone, ...ref }) => ({
        ...ref,
        event:
          startsAt !== null && allDay !== null && timeZone !== null
            ? { startsAt, allDay, timeZone }
            : null,
      }));
    },

    /**
     * D132: the deck's deleted cards since `deletedSince`, proposals excluded (review-owned),
     * newest deleted first. The cursor is `(deletedAt, id)` of the last row of the previous page.
     */
    async listDeleted(
      q: ItemListFilters & {
        deletedSince: Date;
        after?: { deletedAt: string; id: string };
        limit: number;
      },
    ): Promise<ItemRow[]> {
      const conditions = [
        ...filterConditions({ ...q, includeHidden: true }),
        isNotNull(items.deletedAt),
        gte(items.deletedAt, q.deletedSince),
        ne(items.status, 'proposed'),
      ];

      if (q.after) {
        conditions.push(
          sql`(${items.deletedAt}, ${items.id}) < (${q.after.deletedAt}::timestamptz, ${q.after.id}::uuid)`,
        );
      }

      return await db
        .select(itemColumns)
        .from(items)
        .where(and(...conditions))
        .orderBy(desc(items.deletedAt), desc(items.id))
        .limit(q.limit);
    },

    /** D132: clears `deleted_at`; the deferred D95 trigger re-checks the published-has-category rule. */
    async undelete(
      id: string,
      events: readonly ItemEventInput[] = [],
      /** D294: extra writes in the same transaction (reminder state). */
      inTx?: InTx,
    ): Promise<ItemRow> {
      return await db.transaction(async (tx) => {
        const [item] = await tx
          .update(items)
          .set({ deletedAt: null })
          .where(eq(items.id, id))
          .returning(itemColumns);
        await insertItemEvents(tx, item!, events);
        if (inTx) await inTx(tx);
        return item!;
      });
    },

    /** D132: hard-deletes cards deleted before `cutoff`; FKs cascade or set null. Returns the count. */
    async purgeDeletedBefore(cutoff: Date): Promise<number> {
      const removed = await db
        .delete(items)
        .where(and(isNotNull(items.deletedAt), lt(items.deletedAt, cutoff)))
        .returning({ id: items.id });
      return removed.length;
    },

    async update(
      id: string,
      patch: Partial<{
        body: string;
        payload: Record<string, unknown>;
        entities: Entities;
        sourceUrl: string | null;
        cover?: CardCover | null;
        status: ItemStatus;
        title: string;
        verifiedAt: Date | null;
        lastCheckedAt: Date;
      }>,
      categoryIds?: string[],
      /** D187: logged in the same transaction. */
      events: readonly ItemEventInput[] = [],
      /** D294: extra writes in the same transaction (reminder state). */
      inTx?: InTx,
    ): Promise<ItemRow> {
      return await db.transaction(async (tx) => {
        if (Object.keys(patch).length > 0) {
          await tx.update(items).set(patch).where(eq(items.id, id));
        }

        if (categoryIds !== undefined) {
          const [item] = await tx
            .select({ deckId: items.deckId })
            .from(items)
            .where(eq(items.id, id))
            .limit(1);

          if (item) {
            await tx.delete(itemCategories).where(eq(itemCategories.itemId, id));

            if (categoryIds.length > 0) {
              await tx.insert(itemCategories).values(
                categoryIds.map((categoryId) => ({
                  categoryId,
                  itemId: id,
                  deckId: item.deckId,
                })),
              );
            }
          }
        }

        const [updatedItem] = await tx
          .select(itemColumns)
          .from(items)
          .where(eq(items.id, id))
          .limit(1);

        await insertItemEvents(tx, updatedItem!, events);
        if (inTx) await inTx(tx);
        return updatedItem!;
      });
    },

    /**
     * Row-locks a live proposal for the rest of the transaction; false when it is no longer one,
     * so a concurrent publish and discard of one card cannot both win (T052).
     */
    async lockProposal(id: string): Promise<boolean> {
      const rows = await db
        .select({ id: items.id })
        .from(items)
        .where(and(eq(items.id, id), eq(items.status, 'proposed'), isNull(items.deletedAt)))
        .for('update');
      return rows.length > 0;
    },

    /** Row-locks a card for the rest of the transaction and reads it as it is now. */
    async lock(id: string): Promise<ItemRow | null> {
      const [row] = await db.select(itemColumns).from(items).where(eq(items.id, id)).for('update');
      return row ?? null;
    },

    /** Live items in the deck with `status` (the review pill counts proposals, D107). */
    async countByStatus(deckId: string, status: ItemStatus): Promise<number> {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(items)
        .where(and(eq(items.deckId, deckId), eq(items.status, status), isNull(items.deletedAt)));
      return row?.n ?? 0;
    },

    /** ADR-005 soft delete; `at` comes from the service clock so the D132 undo window is testable. */
    async softDelete(
      id: string,
      at: Date = new Date(),
      events: readonly ItemEventInput[] = [],
      /** D636: extra writes in the same transaction (closing reports). */
      inTx?: InTx,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const [item] = await tx
          .update(items)
          .set({ deletedAt: at })
          .where(eq(items.id, id))
          .returning({ id: items.id, deckId: items.deckId, title: items.title });
        if (item) await insertItemEvents(tx, item, events);
        if (inTx) await inTx(tx);
      });
    },

    /** D38: only the category ids `role` can see, so private ids never leak via a shared card. */
    async categoryIdsFor(
      itemIds: string[],
      role: MemberRole | null,
    ): Promise<Map<string, string[]>> {
      const result = new Map<string, string[]>();

      for (const id of itemIds) {
        result.set(id, []);
      }

      if (itemIds.length === 0) {
        return result;
      }

      const rows = await db
        .select({
          categoryId: itemCategories.categoryId,
          itemId: itemCategories.itemId,
        })
        .from(itemCategories)
        .innerJoin(categories, eq(categories.id, itemCategories.categoryId))
        .where(
          and(
            inArray(itemCategories.itemId, itemIds),
            isNull(categories.deletedAt),
            visibleCategoriesWhere(role),
          ),
        )
        .orderBy(itemCategories.createdAt, itemCategories.categoryId);

      for (const row of rows) {
        const categoryIds = result.get(row.itemId);
        if (categoryIds) {
          categoryIds.push(row.categoryId);
        }
      }

      return result;
    },
  };
}

export type ItemsRepo = ReturnType<typeof createItemsRepo>;
