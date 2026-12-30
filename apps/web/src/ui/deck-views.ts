import type { Category } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { orderChips, type ChipView } from './chip-order';
import { VIEW_LABELS } from './deck-views-copy';

/** Which role-gated views a deck shows besides All, Favorites and its categories. */
export interface DeckViewOptions {
  /** `item.archive` roles see Archived. */
  showArchived: boolean;
  /** D165: `item.update` roles see "Links to check". */
  showLinks: boolean;
  /** 069: `item.publish` roles see "Cards to check". */
  showToCheck: boolean;
}

/** A deck's list views in display order: All, categories, then the system views: Favorites, Archived, Links and To check. */
export function deckViews(
  categories: readonly Category[],
  { showArchived, showLinks, showToCheck }: DeckViewOptions,
): ChipView[] {
  const views: ChipView[] = [
    { kind: 'all' },
    ...orderChips(categories).map((cat) => ({ kind: 'category' as const, slug: cat.slug })),
    { kind: 'favorites' },
  ];
  if (showArchived) views.push({ kind: 'archived' });
  if (showLinks) views.push({ kind: 'links' });
  if (showToCheck) views.push({ kind: 'to-check' });
  return views;
}

/** The name a view goes by; a category not (yet) loaded falls back to its slug. */
export function viewLabel(
  view: ChipView,
  categories: readonly Category[],
  language: Language,
): string {
  if (view.kind !== 'category') return VIEW_LABELS[language][view.kind];
  return categories.find((c) => c.slug === view.slug)?.name ?? view.slug;
}
