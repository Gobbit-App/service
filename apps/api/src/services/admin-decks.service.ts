import type { DeckOriginOf } from '../domains/deck-origin';
import type { DbExecutor } from '@gobbit/db';
import type { Language } from '@gobbit/shared/i18n';
import type { Actor } from '../types';
import type { DecisionLogger } from '../lib/decision-event';
import type { Mailer } from '../mail/mailer';
import { deckOwnerEmail } from '../mail/templates';
import { createDecksRepo, type DecksRepo } from '../repositories/decks.repo';
import { createMembershipsRepo } from '../repositories/memberships.repo';
import { createUsersRepo } from '../repositories/users.repo';
import { notFound, unprocessable } from '../errors/http-errors';
import type { DecksService } from './decks.service';
import type { DeckDecisions } from './decks.events';

export interface AdminDecksDeps {
  decks: Pick<DecksRepo, 'listLiveCommunal' | 'listWaitingWithMembers'>;
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  deckService: Pick<DecksService, 'handOver'>;
  mailer: Pick<Mailer, 'send'>;
  origin: string;
  deckOrigin?: DeckOriginOf;
  purgeDeck: (deckId: string) => void;
  deleteMedia: (deckId: string) => Promise<void>;
  decisions: DecisionLogger<DeckDecisions>;
}

/** D578: platform-admin handling of waiting decks (no owner account, D577). */
export function createAdminDecksService(deps: AdminDecksDeps) {
  const { decisions } = deps;
  return {
    listLiveCommunal: (kinds?: ('communal' | 'shared')[]) => deps.decks.listLiveCommunal(kinds),
    listWaiting: () => deps.decks.listWaitingWithMembers(),

    async assignOwner(actor: Actor, deckId: string, userId: string): Promise<void> {
      const requestId = actor.requestId ?? 'unknown';
      const refuse = (reason: 'not_waiting' | 'not_member', detail: string, type: string) => {
        decisions.record('deck.owner_change', {
          outcome: 'refused',
          reason,
          requestId,
          deckId,
          userId,
          actorId: actor.user.id,
        });
        return unprocessable(detail, type);
      };
      const done = await deps.transaction(async (tx) => {
        const deck = await createDecksRepo(tx).lockLive(deckId);
        if (!deck) throw notFound('Deck not found');
        if (deck.ownerAccountId !== null) {
          throw refuse(
            'not_waiting',
            'The deck is not waiting for an owner',
            '/problems/not-waiting',
          );
        }
        if (!(await createMembershipsRepo(tx).findLiveAccepted(deck.id, userId))) {
          throw refuse(
            'not_member',
            'The new owner must be a member of the deck',
            '/problems/not-a-member',
          );
        }
        await deps.deckService.handOver(tx, {
          deckId,
          toUserId: userId,
          actor,
          reason: 'admin',
          keepFormerOwner: false,
        });
        return { deck, heir: await createUsersRepo(tx).findById(userId) };
      });
      decisions.record('deck.owner_change', {
        outcome: 'changed',
        reason: 'admin',
        requestId,
        deckId,
        userId,
        actorId: actor.user.id,
      });
      deps.purgeDeck(deckId);
      if (!done.heir) return;
      try {
        await deps.mailer.send({
          to: done.heir.email,
          ...deckOwnerEmail({
            link: `${(await deps.deckOrigin?.(deckId))?.url ?? deps.origin}/d/${done.deck.slug}`,
            deckName: done.deck.name,
            language: done.deck.language as Language,
          }),
          kind: 'other',
          requestId,
        });
      } catch {
        // the assignment stands; the new owner sees the deck in the app
      }
    },

    async deleteWaiting(actor: Actor, deckId: string): Promise<void> {
      const deleted = await deps.transaction(async (tx) => {
        const decks = createDecksRepo(tx);
        const deck = await decks.lockLive(deckId);
        if (!deck) throw notFound('Deck not found');
        if (deck.ownerAccountId !== null) {
          decisions.record('admin.deck_delete', {
            outcome: 'refused',
            reason: 'not_waiting',
            requestId: actor.requestId ?? 'unknown',
            deckId,
            actorId: actor.user.id,
          });
          throw unprocessable('The deck is not waiting for an owner', '/problems/not-waiting');
        }
        return decks.softDelete(deckId);
      });
      if (!deleted) return;
      deps.purgeDeck(deckId);
      await deps.deleteMedia(deckId);
      decisions.record('admin.deck_delete', {
        outcome: 'deleted',
        requestId: actor.requestId ?? 'unknown',
        deckId,
        actorId: actor.user.id,
      });
    },
  };
}

export type AdminDecksService = ReturnType<typeof createAdminDecksService>;
