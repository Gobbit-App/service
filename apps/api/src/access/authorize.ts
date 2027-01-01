import { can, type DeckKind, type MemberRole, type Permission } from '@gobbit/shared';
import type { MembershipRow } from '@gobbit/db';
import type { CurrentUser } from '../types';
import { forbidden, notFound, secondStepRequired } from '../errors/http-errors';

type RoleMembership = Pick<MembershipRow, 'role' | 'acceptedAt'> & {
  deletedAt?: Date | null;
};

/**
 * D33: users of the deck's owner account are its implicit owner (a stray membership row
 * doesn't change that); otherwise the accepted, live membership's role; else no role.
 * The stored role (D721): it grants nothing by itself, access goes by `resolveRole`.
 */
export function heldRole(
  user: Pick<CurrentUser, 'accountId'>,
  deck: { ownerAccountId: string | null },
  membership: RoleMembership | null,
): MemberRole | null {
  if (deck.ownerAccountId === user.accountId) {
    return 'owner';
  }
  if (!membership || membership.acceptedAt === null || membership.deletedAt) {
    return null;
  }
  return membership.role;
}

/** D718: without a passed second step a maintainer or owner of a shared or communal deck is an editor. */
export function roleInForce(held: MemberRole, kind: DeckKind, stepPassed: boolean): MemberRole {
  const lowered = !stepPassed && kind !== 'personal' && (held === 'owner' || held === 'maintainer');
  return lowered ? 'editor' : held;
}

/** D721: the role in force, the one every access check goes by. */
export function resolveRole(
  user: Pick<CurrentUser, 'accountId' | 'stepPassed'>,
  deck: { ownerAccountId: string | null; kind: DeckKind },
  membership: RoleMembership | null,
): MemberRole | null {
  const held = heldRole(user, deck, membership);
  return held && roleInForce(held, deck.kind, user.stepPassed);
}

/** The deck DTO's `heldRole`: the stored role, only when it is lowered. */
export function loweredFrom(
  user: Pick<CurrentUser, 'accountId' | 'stepPassed'>,
  deck: { ownerAccountId: string | null; kind: DeckKind },
  membership: RoleMembership | null,
): 'owner' | 'maintainer' | undefined {
  const held = heldRole(user, deck, membership);
  if (held !== 'owner' && held !== 'maintainer') return undefined;
  return roleInForce(held, deck.kind, user.stepPassed) === held ? undefined : held;
}

/** D35: no role → 404 (existence isn't leaked); a role without `permission` → 403. */
export function assertPermission(
  role: MemberRole | null,
  permission: Permission,
  notFoundDetail = 'Deck not found',
): MemberRole {
  if (role === null) {
    throw notFound(notFoundDetail);
  }
  if (!can(role, permission)) {
    throw forbidden(permission, role);
  }
  return role;
}

export interface MembershipLookup {
  findActive(deckId: string, userId: string): Promise<RoleMembership | null>;
  hasActiveDomain(deckId: string): Promise<boolean>;
}

export interface AuthorizeOptions {
  /** `ing_` tokens and email-in are no session: they still reach a deck that has an active domain. */
  notASession?: boolean;
}

/**
 * Resolves the caller's role on `deck` and asserts `permission`; returns the role.
 * 062 D599: a scoped session reaches only its own deck (`other_deck`), and a main-domain session
 * never reaches a deck that has an active domain (`deck_on_domain`); both answer the member 404.
 */
export async function authorize(
  user: CurrentUser,
  deck: { id: string; ownerAccountId: string | null; kind: DeckKind },
  permission: Permission,
  memberships: MembershipLookup,
  notFoundDetail?: string,
  opts: AuthorizeOptions = {},
): Promise<MemberRole> {
  const absent = notFoundDetail ?? 'Deck not found';
  if (user.scope && user.scope.deckId !== deck.id) {
    throw notFound(absent, 'other_deck');
  }
  const [membership, onDomain] = await Promise.all([
    deck.ownerAccountId === user.accountId ? null : memberships.findActive(deck.id, user.id),
    user.scope || opts.notASession ? false : memberships.hasActiveDomain(deck.id),
  ]);
  if (onDomain) throw notFound(absent, 'deck_on_domain');
  const held = heldRole(user, deck, membership);
  const role = held && roleInForce(held, deck.kind, user.stepPassed);
  if (role && !can(role, permission) && can(held!, permission)) {
    throw secondStepRequired('not_set_up');
  }
  return assertPermission(role, permission, notFoundDetail);
}
