import type { Item } from '@gobbit/shared';
import type { ReactionKind, ReactionState } from '@gobbit/shared/reactions';
import { HttpError, notFound } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import type { ReactionsRepo } from '../repositories/reactions.repo';
import type { Actor } from '../types';
import type { ReactionDecisions, ReactionSubjects } from './reactions.events';

export interface ReactionsServiceDeps {
  repo: ReactionsRepo;
  getItem: (actor: Actor, itemId: string) => Promise<Item>;
  decisions: DecisionLogger<ReactionDecisions>;
}

export function createReactionsService({ repo, getItem, decisions }: ReactionsServiceDeps) {
  return {
    async set(
      actor: Actor,
      itemId: string,
      kind: ReactionKind,
      on: boolean,
    ): Promise<ReactionState> {
      const { requestId, user } = actor;
      const who: ReactionSubjects & { requestId: string } = {
        requestId: requestId!,
        actorId: user.id,
        itemId,
        kind,
      };
      let item: Item;

      try {
        item = await getItem(actor, itemId);
        // D661: no `reactions` on the DTO means the card takes none; answered like a missing card.
        if (!item.reactions) throw notFound('Item not found');
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) {
          decisions.record('reaction.set', { outcome: 'refused', reason: 'not_found', ...who });
        }
        throw e;
      }

      if (await repo[on ? 'add' : 'remove'](itemId, user.id, kind)) {
        decisions.record('reaction.set', {
          outcome: 'accepted',
          reason: on ? 'added' : 'removed',
          ...who,
          deckId: item.deckId,
        });
      }

      const states = await repo.statesFor(user.id, [itemId]);
      return states.get(itemId)?.[kind] ?? { count: 0, mine: false };
    },
  };
}

export type ReactionsService = ReturnType<typeof createReactionsService>;
