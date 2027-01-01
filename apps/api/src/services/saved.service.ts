import { decodeCursor, encodeCursor } from '@gobbit/shared';
import type { SavedPage, SavedQuery } from '@gobbit/shared/saved';
import { roleInForce } from '../access/authorize';
import { toDeckDto } from '../lib/mappers';
import type { DecksRepo } from '../repositories/decks.repo';
import type { SavedRepo } from '../repositories/saved.repo';
import type { CurrentUser } from '../types';

export function createSavedService(deps: {
  decks: Pick<DecksRepo, 'listForUser'>;
  saved: SavedRepo;
  origin?: string;
}) {
  const { decks, saved, origin } = deps;

  return {
    /** The caller's saved cards in the decks this session reaches (`Saved.reach`). */
    async list(user: CurrentUser, q: SavedQuery): Promise<SavedPage> {
      const memberOf = (await decks.listForUser(user.id, user.accountId))
        .filter((d) => !user.scope || d.deck.id === user.scope.deckId)
        .map(({ deck, heldRole }) => ({
          deck,
          role: roleInForce(heldRole, deck.kind, user.stepPassed),
        }));
      const rows = await saved.list(
        user.id,
        memberOf.map((d) => ({ id: d.deck.id, role: d.role })),
        {
          label: q.label,
          cursor: q.cursor ? decodeCursor(q.cursor) : undefined,
          limit: q.limit + 1,
        },
      );

      const deckById = new Map(
        memberOf.map(({ deck, role }) => {
          const { id, slug, name, language, domain } = toDeckDto(deck, role, origin);
          return [id, { id, slug, name, language, domain }];
        }),
      );
      const page = rows.slice(0, q.limit);
      const last = page.at(-1);
      return {
        data: page.map(({ deckId, markedAt: _, ...card }) => ({
          ...card,
          deck: deckById.get(deckId)!,
        })),
        nextCursor:
          rows.length > q.limit && last
            ? encodeCursor({ createdAt: last.markedAt, id: last.itemId })
            : null,
      };
    },
  };
}

export type SavedService = ReturnType<typeof createSavedService>;
