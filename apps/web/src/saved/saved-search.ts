import type { SavedLabel } from '@gobbit/shared/saved';

/** In display order; the record makes a missing label fail typecheck. */
export const SAVED_LABEL_NAMES: Record<SavedLabel, string> = {
  favorite: 'Favorite',
  like: 'Liked',
  useful: 'Useful',
};

const LABELS = Object.keys(SAVED_LABEL_NAMES) as SavedLabel[];

export type CardBack = '/saved' | `/saved?label=${SavedLabel}`;

const CARD_BACKS: CardBack[] = ['/saved', ...LABELS.map((l) => `/saved?label=${l}` as const)];

// Both return the key even when absent: the router keeps the raw value for a key left out.
export function parseSavedSearch(search: Record<string, unknown>): { label?: SavedLabel } {
  return { label: LABELS.find((l) => l === search['label']) };
}

export function parseCardSearch(search: Record<string, unknown>): { back?: CardBack } {
  return { back: CARD_BACKS.find((b) => b === search['back']) };
}
