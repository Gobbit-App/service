import type { SavedLabel } from '@gobbit/shared/saved';
import type { IconName } from '../ui/icons/Icon';

/** In display order; the record makes a missing label fail typecheck. */
export const LABEL_ICONS: Record<SavedLabel, IconName> = {
  favorite: 'star',
  like: 'thumb-up',
  useful: 'lightbulb',
};

export const LABEL_ORDER = Object.keys(LABEL_ICONS) as SavedLabel[];

export type CardBack = '/saved' | `/saved?label=${SavedLabel}`;

const CARD_BACKS: CardBack[] = ['/saved', ...LABEL_ORDER.map((l) => `/saved?label=${l}` as const)];

// Both return the key even when absent: the router keeps the raw value for a key left out.
export function parseSavedSearch(search: Record<string, unknown>): { label?: SavedLabel } {
  return { label: LABEL_ORDER.find((l) => l === search['label']) };
}

export function parseCardSearch(search: Record<string, unknown>): { back?: CardBack } {
  return { back: CARD_BACKS.find((b) => b === search['back']) };
}
