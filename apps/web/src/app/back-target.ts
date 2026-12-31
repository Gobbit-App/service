import type { CardBack } from '../saved/saved-search';
import { deckHref } from '../ui/chip-order';
import { getDeckHost } from './host';

/** The deck list; `/` alone redirects to the last deck. */
export const DECK_LIST_HREF = '/?all=true';

/** Which screen the header sits on, with what its back target needs (D200). */
export type BackScreen =
  | { kind: 'home' }
  | { kind: 'top'; lastDeck?: string | null }
  | { kind: 'deck' }
  | { kind: 'deck-page'; deckSlug: string }
  | { kind: 'new-card'; deckSlug: string }
  | { kind: 'card'; deckSlug: string; back?: CardBack }
  | { kind: 'edit'; itemId: string; deckSlug: string; from?: 'review'; back?: string };

/**
 * D200 / FR-001–FR-003: the header back target, one level up the hierarchy and never history.
 * D267: every page inside a deck (settings, review, log, a category…) goes up to the deck's
 * main page; only the main page goes up to the deck list.
 * `null` means no back control: the top is the deck list, or the deck itself on a deck host.
 */
export function backTarget(screen: Exclude<BackScreen, { kind: 'home' | 'deck' }>): string;
export function backTarget(screen: BackScreen): string | null;
export function backTarget(screen: BackScreen): string | null {
  switch (screen.kind) {
    case 'home':
      return null;
    case 'top':
      // D267: a page outside any deck (Settings, Share) returns to the deck you came from.
      return screen.lastDeck ? deckHref(screen.lastDeck) : DECK_LIST_HREF;
    case 'deck':
      return getDeckHost() ? null : DECK_LIST_HREF;
    case 'deck-page':
    case 'new-card':
      return deckHref(screen.deckSlug);
    case 'card':
      // D672: a card opened from Saved goes back there.
      return screen.back ?? deckHref(screen.deckSlug);
    case 'edit':
      // D320: the editor returns to the page that opened it (Browse, a list…), else its card.
      if (screen.from === 'review') return deckHref(screen.deckSlug, 'review');
      return screen.back ?? `/i/${encodeURIComponent(screen.itemId)}`;
  }
}
