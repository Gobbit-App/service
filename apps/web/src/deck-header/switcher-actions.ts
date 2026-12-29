import type { Category, Deck } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { getDeckHost } from '../app/host';
import { decksHere, followHandoff, handoffUrl } from '../app/handoff';
import { DECK_LIST_HREF } from '../app/back-target';
import { chipHref, deckHref, sameView, type ChipView } from '../ui/chip-order';
import { deckViews, viewLabel, type DeckViewOptions } from '../ui/deck-views';
import type { MenuAction } from '../ui/MoreMenu';
import { DECK_HEADER_COPY } from './deck-header-copy';

/**
 * D381: the deck switcher. Every deck the user is in (API order), the current one checked, each
 * opening on its main page; then the deck list itself.
 */
export function deckSwitchActions(
  decks: readonly Pick<Deck, 'id' | 'slug' | 'name' | 'domain'>[],
  currentSlug: string,
  language: Language,
): MenuAction[] {
  const rows = decksHere(decks).map((deck) => {
    const target = handoffUrl(deck);
    return {
      key: `deck-${deck.id}`,
      label: deck.name,
      checked: deck.slug === currentSlug,
      ...(target ? { onSelect: () => followHandoff(deck, target) } : { href: deckHref(deck.slug) }),
    };
  });
  // FR-024: a deck host has no deck list to go back to.
  return getDeckHost()
    ? rows
    : [
        ...rows,
        {
          key: 'all-decks',
          label: DECK_HEADER_COPY[language].allDecks,
          icon: 'list',
          href: DECK_LIST_HREF,
        },
      ];
}

/**
 * D381: the category switcher lists the same views the chip row did, the current one checked.
 * `active` is null off the list views (search results): nothing is checked.
 */
export function categorySwitchActions(
  deckSlug: string,
  categories: readonly Category[],
  active: ChipView | null,
  options: DeckViewOptions,
  language: Language,
): MenuAction[] {
  return deckViews(categories, options).map((view) => ({
    key: view.kind === 'category' ? `category-${view.slug}` : view.kind,
    label: viewLabel(view, categories, language),
    href: chipHref(deckSlug, view),
    checked: active !== null && sameView(view, active),
  }));
}
