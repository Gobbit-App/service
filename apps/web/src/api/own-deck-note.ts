import type { QueryClient } from '@tanstack/react-query';
import type { DeckDetail } from '@gobbit/shared';
import { api, unwrap } from './client';

/** `PUT /me/own-deck-note` (idempotent): ends the caller's own-deck note for good. */
export const markOwnDeckNoteDone = (action: 'opened' | 'dismissed'): Promise<unknown> =>
  unwrap(api.PUT('/me/own-deck-note', { body: { action } }));

/** The note is per member, not per deck: clear it on every cached deck detail (`['decks', slug]`). */
export const clearOwnDeckNote = (queryClient: QueryClient): void => {
  queryClient.setQueriesData<DeckDetail>(
    { predicate: ({ queryKey }) => queryKey[0] === 'decks' && queryKey.length === 2 },
    (prev) => (prev ? { ...prev, ownDeckNote: null } : prev),
  );
};
