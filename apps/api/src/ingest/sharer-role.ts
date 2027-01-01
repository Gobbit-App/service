import type { MemberRole } from '@gobbit/shared';
import { heldRole, roleInForce, type MembershipLookup } from '../access/authorize';
import type { DecksRepo } from '../repositories/decks.repo';
import type { UsersRepo } from '../repositories/users.repo';

/**
 * D33 for the worker: the sharer's role on the deck when the job runs (membership may have
 * changed since the share): the role in force, and the stored one only for why a share is held
 * (D729). The share counts as passed when it says so and the sharer still has a method. Both null when the user, the deck or the membership is gone.
 */
export function createSharerRole(deps: {
  users: Pick<UsersRepo, 'findById' | 'hasSecondStepMethod'>;
  decks: Pick<DecksRepo, 'findById'>;
  memberships: MembershipLookup;
}) {
  return async function roleOf(
    deckId: string,
    userId: string,
    sharePassed = false,
  ): Promise<{ role: MemberRole | null; heldRole: MemberRole | null }> {
    const [user, deck] = await Promise.all([
      deps.users.findById(userId),
      deps.decks.findById(deckId),
    ]);
    if (!user || !deck) return { role: null, heldRole: null };
    const membership =
      deck.ownerAccountId === user.accountId
        ? null
        : await deps.memberships.findActive(deck.id, user.id);
    const held = heldRole(user, deck, membership);
    const stepPassed = sharePassed && (await deps.users.hasSecondStepMethod(user.id));
    return { role: held && roleInForce(held, deck.kind, stepPassed), heldRole: held };
  };
}
