import type { Item } from '@gobbit/shared';

import type { Language } from '@gobbit/shared/i18n';
import { BROWSE_COPY } from './browse-copy';

/** Data-model §5: how a card got into the deck, in the Source pane's words. */
export function sourceKindLabel(kind: Item['sourceKind'], language: Language = 'en'): string {
  return BROWSE_COPY[language].sourceKinds[kind];
}

export function itemTypeLabel(type: Item['type'], language: Language = 'en'): string {
  return BROWSE_COPY[language].types[type];
}
