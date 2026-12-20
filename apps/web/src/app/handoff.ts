import type { Deck } from '@gobbit/shared';
import { api, unwrap } from '../api/client';
import { getDeckHost } from './host';

type HandoffDeck = Pick<Deck, 'id' | 'slug' | 'domain'>;

/** FR-015: on main, a deck with its own domain is opened there, through a single-use sign-in link. */
export const handoffUrl = (deck: Pick<Deck, 'domain'>): string | null =>
  getDeckHost() ? null : (deck.domain?.url ?? null);

/** On a deck host only that deck exists for the person. */
export const decksHere = <T extends Pick<Deck, 'slug'>>(decks: readonly T[]): T[] => {
  const host = getDeckHost();
  return host ? decks.filter((d) => d.slug === host.slug) : [...decks];
};

export async function openOnDeckHost(deck: HandoffDeck, next?: string): Promise<void> {
  const { url } = await unwrap(
    api.POST('/decks/{id}/handoff', {
      params: { path: { id: deck.id } },
      body: next ? { next } : {},
    }),
  );
  window.location.assign(url);
}

/** Link click: the hand-off, falling back to the deck's own address (its sign-in) if it fails. */
export function followHandoff(deck: HandoffDeck, fallback: string, next?: string): void {
  openOnDeckHost(deck, next).catch(() => window.location.assign(fallback));
}
