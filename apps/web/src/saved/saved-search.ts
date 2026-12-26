import type { SavedLabel } from '@gobbit/shared/saved';

/** In display order; the record makes a missing label fail typecheck. */
export const LABEL_COPY: Record<SavedLabel, { row: string; filter: string; button: string }> = {
  favorite: { row: 'Favorite', filter: 'Favorites', button: 'Favorite' },
  like: { row: 'Liked', filter: 'Liked', button: 'Like' },
  useful: { row: 'Useful', filter: 'Useful', button: 'Useful' },
};

export const LABEL_ORDER = Object.keys(LABEL_COPY) as SavedLabel[];

export type CardBack = '/saved' | `/saved?label=${SavedLabel}`;

const CARD_BACKS: CardBack[] = ['/saved', ...LABEL_ORDER.map((l) => `/saved?label=${l}` as const)];

// Both return the key even when absent: the router keeps the raw value for a key left out.
export function parseSavedSearch(search: Record<string, unknown>): { label?: SavedLabel } {
  return { label: LABEL_ORDER.find((l) => l === search['label']) };
}

export function parseCardSearch(search: Record<string, unknown>): { back?: CardBack } {
  return { back: CARD_BACKS.find((b) => b === search['back']) };
}
