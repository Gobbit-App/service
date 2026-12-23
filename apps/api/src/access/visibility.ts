import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { can, type MemberRole } from '@gobbit/shared';
import { categories, decks, itemCategories, items } from '@gobbit/db';

/** True when `role` may see `private` categories (and the cards only they hold). */
export function canSeePrivate(role: MemberRole | null): boolean {
  return role !== null && can(role, 'category.read_private');
}

/**
 * D38: the single category-visibility predicate. Owners/maintainers see everything,
 * editors/readers see shared + public, no role sees public only (Phase 8).
 */
export function visibleCategoriesWhere(role: MemberRole | null): SQL {
  if (canSeePrivate(role)) {
    return sql`true`;
  }
  if (role === null) {
    return eq(categories.visibility, 'public');
  }
  return inArray(categories.visibility, ['shared', 'public']);
}

/** D38: the item (outer `items` row) sits in at least one live category `role` can see. */
export function itemHasVisibleCategory(role: MemberRole | null): SQL {
  return sql`exists (
    select 1 from ${itemCategories}
    inner join ${categories} on ${categories.id} = ${itemCategories.categoryId}
    where ${itemCategories.itemId} = ${items.id}
      and ${categories.deletedAt} is null
      and ${visibleCategoriesWhere(role)}
  )`;
}

/**
 * D292: the reveal predicate, applied wherever `itemHasVisibleCategory()` is. Members never see a
 * reminder before its reveal time on lists, search or counts (the creator and private-category
 * roles still open it by id, and in Upcoming); anonymous readers never see reminders at all.
 */
export function itemRevealedWhere(role: MemberRole | null): SQL {
  if (role === null) {
    // D525: surveys show to visitors only when the card and its communal deck both opt in.
    return sql`(${items.type} <> 'reminder' and (${items.type}::text <> 'survey' or (${items.payload}->>'showToVisitors' = 'true' and exists (select 1 from ${decks} d where d.id = ${items.deckId} and d.kind = 'communal' and d.surveys_public))))`;
  }
  return sql`(${items.revealAt} is null or ${items.revealAt} <= now())`;
}

export interface DeckRole {
  id: string;
  role: MemberRole;
}

/**
 * One clause per role present, so each deck is read with that role's visibility.
 * `decksIn` must not be empty: the result is then `undefined`, which filters nothing.
 */
export function byRole(
  decksIn: DeckRole[],
  column: PgColumn,
  perRole: (role: MemberRole) => SQL | undefined,
) {
  const roles = [...new Set(decksIn.map((d) => d.role))];
  return or(
    ...roles.map((role) =>
      and(
        inArray(
          column,
          decksIn.filter((d) => d.role === role).map((d) => d.id),
        ),
        perRole(role),
      ),
    ),
  );
}
