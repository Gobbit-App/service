import type { Category } from '@gobbit/shared';
import { readCategoryOrder, type CategoryOrder } from './category-order';

/** Category view type: all, favorites, archived, or a specific category. */
export type ChipView =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'archived' }
  | { kind: 'links' }
  | { kind: 'to-check' }
  | { kind: 'category'; slug: string };

/**
 * Sort categories: default first, then by `order` (D402) — name A–Z, or creation time oldest /
 * newest first (ties by position, then name). The order defaults to this device's choice.
 */
export function orderChips(
  categories: readonly Category[],
  order: CategoryOrder = readCategoryOrder(),
): Category[] {
  const arr = [...categories];
  arr.sort((a, b) => {
    if (a.isDefault !== b.isDefault) {
      return a.isDefault ? -1 : 1;
    }
    if (order !== 'name') {
      const sign = order === 'oldest' ? 1 : -1;
      const created = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (created !== 0) return sign * created;
      if (a.position !== b.position) return sign * (a.position - b.position);
    }
    return a.name.localeCompare(b.name);
  });
  return arr;
}

/**
 * D143: the one place a deck link is built. `path` is appended as given (already-encoded
 * segments, no leading slash needed); the slug is always encoded.
 */
export function deckHref(deckSlug: string, path = ''): string {
  const base = `/d/${encodeURIComponent(deckSlug)}`;
  const rest = path.replace(/^\/+/, '');
  return rest ? `${base}/${rest}` : base;
}

/** Build href for a chip view. */
export function chipHref(deckSlug: string, view: ChipView): string {
  switch (view.kind) {
    case 'all':
      return deckHref(deckSlug);
    case 'favorites':
      return deckHref(deckSlug, 'favorites');
    case 'archived':
      return deckHref(deckSlug, 'archived');
    case 'links':
      return deckHref(deckSlug, 'links');
    case 'to-check':
      return deckHref(deckSlug, 'to-check');
    case 'category':
      return deckHref(deckSlug, `c/${encodeURIComponent(view.slug)}`);
  }
}

/** Parse pathname to extract deck slug and view, or null if invalid. */
export function viewFromPath(pathname: string): { deckSlug: string; view: ChipView } | null {
  const path = pathname.replace(/^\/+|\/+$/g, '');

  const allMatch = path.match(/^d\/([^/]+)$/);
  if (allMatch) {
    return {
      deckSlug: decodeURIComponent(allMatch[1]),
      view: { kind: 'all' },
    };
  }

  const favMatch = path.match(/^d\/([^/]+)\/favorites$/);
  if (favMatch) {
    return {
      deckSlug: decodeURIComponent(favMatch[1]),
      view: { kind: 'favorites' },
    };
  }

  const archMatch = path.match(/^d\/([^/]+)\/archived$/);
  if (archMatch) {
    return {
      deckSlug: decodeURIComponent(archMatch[1]),
      view: { kind: 'archived' },
    };
  }

  const linksMatch = path.match(/^d\/([^/]+)\/links$/);
  if (linksMatch) {
    return { deckSlug: decodeURIComponent(linksMatch[1]), view: { kind: 'links' } };
  }

  const toCheckMatch = path.match(/^d\/([^/]+)\/to-check$/);
  if (toCheckMatch) {
    return { deckSlug: decodeURIComponent(toCheckMatch[1]), view: { kind: 'to-check' } };
  }

  const catMatch = path.match(/^d\/([^/]+)\/c\/([^/]+)$/);
  if (catMatch) {
    return {
      deckSlug: decodeURIComponent(catMatch[1]),
      view: {
        kind: 'category',
        slug: decodeURIComponent(catMatch[2]),
      },
    };
  }

  return null;
}

/** Check if two views are the same. */
export function sameView(a: ChipView, b: ChipView): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === 'category' && b.kind === 'category') {
    return a.slug === b.slug;
  }
  return true;
}
