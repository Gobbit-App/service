import type { Item } from '@gobbit/shared';
import { relativeTime } from './relative-time';

/** Edits closer than this to creation (same request, publish in one go) still read as "Added". */
const EDIT_GRACE_MS = 60_000;

export type CardAge = {
  kind: 'added' | 'edited';
  /** e.g. "3 weeks ago", "yesterday". */
  relative: string;
  /** The instant described (for `<time dateTime>` and the hover title). */
  at: Date;
};

function parse(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * When a card was added, or last edited when that came later. `updatedAt` only moves on content
 * changes (DB trigger), never on favorites or embeddings, so "Edited" means someone changed it.
 */
export function cardAge(
  item: Pick<Item, 'createdAt' | 'updatedAt'>,
  now: Date,
  locale?: string,
): CardAge | null {
  const created = parse(item.createdAt);
  if (!created) return null;
  const updated = parse(item.updatedAt);

  if (updated && updated.getTime() - created.getTime() > EDIT_GRACE_MS) {
    return { kind: 'edited', relative: relativeTime(updated, now, locale), at: updated };
  }
  return { kind: 'added', relative: relativeTime(created, now, locale), at: created };
}

/** The English sentence; Hebrew callers build theirs from copy. */
export function cardAgeLabel(age: CardAge): string {
  return `${age.kind === 'added' ? 'Added' : 'Edited'} ${age.relative}`;
}
