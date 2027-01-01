import type { DeckKind } from '@gobbit/shared';
import type { CurrentUser } from '../types';
import { secondStepRequired } from '../errors/http-errors';

type Passed = Pick<CurrentUser, 'email' | 'secondStepAt'>;

/** D734: a sensitive change needs a second step passed within the window. */
export function createRecentStep(deps: {
  windowHours: number;
  isAdmin: (user: Passed) => boolean;
  now: () => Date;
}) {
  const window = deps.windowHours * 3_600_000;

  function require(user: Passed): void {
    if (!user.secondStepAt) throw secondStepRequired('not_set_up');
    if (deps.now().getTime() - user.secondStepAt.getTime() > window) {
      throw secondStepRequired('not_fresh');
    }
  }

  return {
    require,
    /**
     * Call once the permission is settled. An administrator is asked for every change in a
     * communal deck, so call it only for someone who maintains or owns the deck.
     */
    forDeck(user: Passed, deck: { kind: DeckKind }, sensitive: boolean): void {
      if (deck.kind === 'personal') return;
      if (sensitive || (deck.kind === 'communal' && deps.isAdmin(user))) require(user);
    },
  };
}

export type RecentStep = ReturnType<typeof createRecentStep>;
