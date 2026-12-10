import type { MembershipLookup } from './authorize';
import { resolveRole } from './authorize';
import type { UsersRepo } from '../repositories/users.repo';

/** D473/D531: an invite works only while its inviter is a live user who still resolves to owner of the deck. */
export async function inviterStillOwner(
  deps: { users: Pick<UsersRepo, 'findById'>; memberships: MembershipLookup },
  inviterId: string | null,
  deck: { id: string; ownerAccountId: string | null },
): Promise<boolean> {
  const inviter = inviterId ? await deps.users.findById(inviterId) : null;
  if (!inviter) return false;
  const m =
    deck.ownerAccountId === inviter.accountId
      ? null
      : await deps.memberships.findActive(deck.id, inviter.id);
  return resolveRole(inviter, deck, m) === 'owner';
}
