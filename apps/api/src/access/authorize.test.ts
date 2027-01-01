import { can, deckKinds, memberRoles, permissions } from '@gobbit/shared';
import { describe, it, expect, vi } from 'vitest';
import { HttpError } from '../errors/http-errors';
import { authorize, heldRole, resolveRole } from './authorize';

const user = {
  id: 'u1',
  accountId: 'acc-1',
  email: 'a@b.c',
  displayName: 'A',
  secondStepAt: new Date(),
  hasMethod: true,
  stepPassed: true,
};
const deck = { id: 'd1', ownerAccountId: 'acc-2', kind: 'shared' as const };
const ownDeck = { id: 'd2', ownerAccountId: 'acc-1', kind: 'shared' as const };

describe('resolveRole', () => {
  it('returns owner for the owner account even with a stray membership row', () => {
    const stray = { role: 'reader' as const, acceptedAt: new Date() };
    expect(resolveRole(user, ownDeck, stray)).toBe('owner');
  });

  it('returns null for a pending membership', () => {
    expect(resolveRole(user, deck, { role: 'editor', acceptedAt: null })).toBeNull();
  });

  it('returns the role of an accepted membership', () => {
    expect(resolveRole(user, deck, { role: 'editor', acceptedAt: new Date() })).toBe('editor');
  });

  it('returns null for a soft-deleted membership', () => {
    const m = { role: 'editor' as const, acceptedAt: new Date(), deletedAt: new Date() };
    expect(resolveRole(user, deck, m)).toBeNull();
  });

  it('returns null without a membership', () => {
    expect(resolveRole(user, deck, null)).toBeNull();
  });
});

describe('authorize', () => {
  it('throws 404 when the caller has no role', async () => {
    const memberships = {
      findActive: vi.fn().mockResolvedValue(null),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
    };
    const err = await authorize(user, deck, 'deck.read', memberships).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(404);
  });

  it('throws 403 with permission and role extensions when the role lacks the permission', async () => {
    const memberships = {
      findActive: vi.fn().mockResolvedValue({ role: 'reader', acceptedAt: new Date() }),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
    };
    const err = await authorize(user, deck, 'deck.delete', memberships).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(403);
    expect(err.extensions).toEqual({ permission: 'deck.delete', role: 'reader' });
  });

  it('returns the role when allowed', async () => {
    const memberships = {
      findActive: vi.fn().mockResolvedValue({ role: 'editor', acceptedAt: new Date() }),
      hasActiveDomain: vi.fn().mockResolvedValue(false),
    };
    await expect(authorize(user, deck, 'item.create', memberships)).resolves.toBe('editor');
    expect(memberships.findActive).toHaveBeenCalledWith('d1', 'u1');
  });

  it('skips the membership lookup for the owner account', async () => {
    const memberships = { findActive: vi.fn(), hasActiveDomain: vi.fn().mockResolvedValue(false) };
    await expect(authorize(user, ownDeck, 'deck.delete', memberships)).resolves.toBe('owner');
    expect(memberships.findActive).not.toHaveBeenCalled();
  });

  describe('domain scope (D599)', () => {
    const editor = { role: 'editor' as const, acceptedAt: new Date() };
    const lookup = (onDomain: boolean) => ({
      findActive: vi.fn().mockResolvedValue(editor),
      hasActiveDomain: vi.fn().mockResolvedValue(onDomain),
    });
    const scoped = (deckId: string) => ({ ...user, scope: { deckId, domainId: 'dom1' } });

    it('lets a scoped session reach its own deck without asking about the domain', async () => {
      const m = lookup(true);
      await expect(authorize(scoped('d1'), deck, 'item.read', m)).resolves.toBe('editor');
      expect(m.hasActiveDomain).not.toHaveBeenCalled();
    });

    it('answers the member 404 for another deck, tagged other_deck', async () => {
      const err = await authorize(scoped('d9'), deck, 'item.read', lookup(false)).catch((e) => e);
      expect(err).toMatchObject({
        status: 404,
        detail: 'Deck not found',
        scopeReason: 'other_deck',
      });
    });

    it('answers 404 deck_on_domain to a main session, unless the caller is no session', async () => {
      const err = await authorize(user, deck, 'item.read', lookup(true)).catch((e) => e);
      expect(err).toMatchObject({ status: 404, scopeReason: 'deck_on_domain' });
      await expect(
        authorize(user, deck, 'item.read', lookup(true), undefined, { notASession: true }),
      ).resolves.toBe('editor');
    });
  });
});

describe('role in force without a passed second step (D718, D721)', () => {
  const unpassed = { ...user, secondStepAt: null, hasMethod: false, stepPassed: false };
  const cases = memberRoles.flatMap((stored) =>
    deckKinds.flatMap((kind) => [true, false].map((passed) => ({ stored, kind, passed }))),
  );

  it.each(cases)('$stored in a $kind deck, passed: $passed', ({ stored, kind, passed }) => {
    const lowered =
      !passed && kind !== 'personal' && (stored === 'owner' || stored === 'maintainer');
    const who = passed ? user : unpassed;
    const membership = { role: stored, acceptedAt: new Date() };
    const target = { ...deck, kind };
    const inForce = resolveRole(who, target, membership);
    expect(inForce).toBe(lowered ? 'editor' : stored);
    for (const permission of permissions) {
      expect(can(inForce!, permission), permission).toBe(
        can(lowered ? 'editor' : stored, permission),
      );
    }
    expect(heldRole(who, target, membership)).toBe(stored);
  });

  it('lowers the implicit owner of the owner account, except in a personal deck', () => {
    expect(resolveRole(unpassed, ownDeck, null)).toBe('editor');
    expect(resolveRole(unpassed, { ...ownDeck, kind: 'personal' }, null)).toBe('owner');
    expect(heldRole(unpassed, ownDeck, null)).toBe('owner');
  });

  it('gives no role where there is none', () => {
    expect(resolveRole(unpassed, deck, null)).toBeNull();
    expect(heldRole(unpassed, deck, null)).toBeNull();
    expect(heldRole(unpassed, deck, { role: 'owner', acceptedAt: null })).toBeNull();
  });

  const lookup = (role: 'owner' | 'maintainer') => ({
    findActive: vi.fn().mockResolvedValue({ role, acceptedAt: new Date() }),
    hasActiveDomain: vi.fn().mockResolvedValue(false),
  });

  it('answers not_set_up when only the second step is missing', async () => {
    await expect(authorize(unpassed, deck, 'deck.delete', lookup('owner'))).rejects.toMatchObject({
      status: 403,
      type: '/problems/second-step-required',
      extensions: { reason: 'not_set_up' },
    });
  });

  it('answers the ordinary 403 when the stored role lacks the permission too', async () => {
    await expect(
      authorize(unpassed, deck, 'deck.delete', lookup('maintainer')),
    ).rejects.toMatchObject({ status: 403, type: '/problems/forbidden' });
  });

  it('returns editor for what an editor may do', async () => {
    await expect(authorize(unpassed, deck, 'item.create', lookup('owner'))).resolves.toBe('editor');
  });
});
